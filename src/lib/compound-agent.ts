// Orchestrates the review pipeline: retrieve -> review -> reconcile -> store.
//
// The agent is "compound" because it chains more than one model call: one for
// the review itself, and a second one that reconciles the new findings against
// similar findings from past reviews so that comparable code gets comparable
// feedback across runs.
//
// Only the review step is fatal. Retrieval, reconciliation and storage are
// progressive enhancements — if Pinecone is not configured or is unreachable,
// the pipeline degrades to a plain single-pass review.

import { REVIEW_MODEL, extractText, getAnthropicClient, parseJson } from "./anthropic";
import { reviewCode } from "./ai-reviewer";
import type {
  AgentResult,
  PipelineStep,
  PipelineStepName,
  ReviewIssue,
  ReviewResult,
  SimilarFinding,
  StoredFinding,
} from "./types";
import type { DifficultyLevel, SupportedLanguage } from "./validation";
import { retrieveSimilarFindings, storeFindings } from "./vector-store";

export type { AgentResult, PipelineStep };

const MAX_PAST_FINDINGS = 5;
const SNIPPET_CONTEXT_LINES = 5;

function describeError(err: unknown): string {
  return err instanceof Error ? err.message : "Unknown error";
}

/**
 * Run a non-fatal pipeline step, recording its duration and outcome.
 * Returns `undefined` if the step failed.
 */
async function trackStep<T>(
  steps: PipelineStep[],
  step: PipelineStepName,
  run: () => Promise<T>,
  describe: (value: T) => string
): Promise<T | undefined> {
  const startedAt = Date.now();
  try {
    const value = await run();
    steps.push({
      step,
      durationMs: Date.now() - startedAt,
      status: "success",
      detail: describe(value),
    });
    return value;
  } catch (err) {
    steps.push({
      step,
      durationMs: Date.now() - startedAt,
      status: "error",
      detail: describeError(err),
    });
    return undefined;
  }
}

export async function runCompoundReview(
  code: string,
  language: SupportedLanguage,
  difficulty: DifficultyLevel
): Promise<AgentResult> {
  const pipelineSteps: PipelineStep[] = [];

  const pastFindings =
    (await trackStep(
      pipelineSteps,
      "retrieve",
      () => retrieveSimilarFindings(code, language, MAX_PAST_FINDINGS),
      (findings) => `Found ${findings.length} similar past findings`
    )) ?? [];

  const reviewStartedAt = Date.now();
  let review: ReviewResult;
  try {
    review = await reviewCode(code, language, difficulty);
  } catch (err) {
    pipelineSteps.push({
      step: "review",
      durationMs: Date.now() - reviewStartedAt,
      status: "error",
      detail: describeError(err),
    });
    throw err;
  }
  pipelineSteps.push({
    step: "review",
    durationMs: Date.now() - reviewStartedAt,
    status: "success",
    detail: `${review.issues.length} issues found, score ${review.overallScore}`,
  });

  let consistencyNotes: string[] = [];
  if (pastFindings.length > 0 && review.issues.length > 0) {
    consistencyNotes =
      (await trackStep(
        pipelineSteps,
        "reconcile",
        () => reconcileFindings(review.issues, pastFindings, language, difficulty),
        (notes) => `${notes.length} consistency notes`
      )) ?? [];
  } else {
    pipelineSteps.push({
      step: "reconcile",
      durationMs: 0,
      status: "skipped",
      detail:
        pastFindings.length === 0
          ? "No past findings to reconcile against"
          : "No new issues to reconcile",
    });
  }

  const findings: StoredFinding[] = review.issues.map((issue) => ({
    id: crypto.randomUUID(),
    type: issue.type,
    severity: issue.severity,
    title: issue.title,
    explanation: issue.explanation,
    suggestion: issue.suggestion,
    language,
    codeSnippet: extractRelevantSnippet(code, issue.line),
    reviewedAt: new Date().toISOString(),
  }));

  const storeResult = await trackStep(
    pipelineSteps,
    "store",
    () => storeFindings(findings),
    (result) => `Stored ${result.stored} findings`
  );

  return {
    review,
    pastFindingsUsed: pastFindings.length,
    consistencyNotes,
    findingsStored: storeResult?.stored ?? 0,
    pipelineSteps,
  };
}

/**
 * Compare the current findings against similar past ones and return short
 * notes about any inconsistencies, e.g. the same pattern being rated HIGH in
 * one review and MEDIUM in the next.
 */
async function reconcileFindings(
  currentIssues: ReviewIssue[],
  pastFindings: SimilarFinding[],
  language: string,
  difficulty: DifficultyLevel
): Promise<string[]> {
  const currentSummary = currentIssues
    .map(
      (issue, i) =>
        `${i + 1}. [${issue.severity.toUpperCase()} ${issue.type}] ${issue.title}: ${issue.explanation}`
    )
    .join("\n");

  const pastSummary = pastFindings
    .map(
      ({ finding, score }, i) =>
        `${i + 1}. [${finding.severity.toUpperCase()} ${finding.type}] ${finding.title}: ${finding.explanation} (similarity: ${(score * 100).toFixed(0)}%)`
    )
    .join("\n");

  const message = await getAnthropicClient().messages.create({
    model: REVIEW_MODEL,
    max_tokens: 1024,
    system: `You are a QA reviewer checking code review consistency. Compare the current review findings against similar past findings. Return ONLY a JSON array of strings — each string is a brief consistency note. If everything is consistent, return an empty array []. Do not wrap in markdown.

Examples of notes:
- "Issue #2 was previously rated HIGH but is now MEDIUM — consider if severity should match"
- "Issue #1 matches past finding #3 — recommendations are consistent"
- "Different fix suggested for the same pattern: past said X, now says Y"

Keep notes under 120 characters each. Return at most 5 notes.`,
    messages: [
      {
        role: "user",
        content: `Language: ${language}\nDifficulty: ${difficulty}\n\nCURRENT FINDINGS:\n${currentSummary}\n\nSIMILAR PAST FINDINGS:\n${pastSummary}`,
      },
    ],
  });

  const text = extractText(message);
  if (!text) return [];

  try {
    const parsed = parseJson<unknown>(text);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((note): note is string => typeof note === "string");
  } catch {
    return [];
  }
}

/** Take the lines surrounding a finding so the vector store holds context, not the whole file. */
function extractRelevantSnippet(code: string, line?: number | null): string {
  const lines = code.split("\n");
  if (!line) return lines.slice(0, 10).join("\n");

  const start = Math.max(0, line - SNIPPET_CONTEXT_LINES - 1);
  const end = Math.min(lines.length, line + SNIPPET_CONTEXT_LINES);
  return lines.slice(start, end).join("\n");
}
