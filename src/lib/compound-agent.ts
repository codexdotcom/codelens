// src/lib/compound-agent.ts
// Compound Agent: orchestrates the full review pipeline.
//
// Pipeline:
// 1. RETRIEVE — fetch similar past findings from the vector store
// 2. REVIEW — run the primary AI code review
// 3. RECONCILE — cross-check new findings against past findings for consistency
// 4. STORE — save new findings to the vector store for future runs
//
// The agent is "compound" because it chains multiple LLM calls:
// one for the review, one for consistency reconciliation (if past findings exist).
// This ensures that similar code patterns get similar feedback across different runs.

import Anthropic from "@anthropic-ai/sdk";
import { v4 as uuidv4 } from "uuid";
import type { SupportedLanguage, DifficultyLevel } from "./validation";
import { reviewCode, type ReviewResult, type ReviewIssue } from "./ai-reviewer";
import {
  retrieveSimilarFindings,
  storeFindings,
  type StoredFinding,
  type SimilarFinding,
} from "./vector-store";

// ---- Types ----

export interface AgentResult {
  review: ReviewResult;
  pastFindingsUsed: number;
  consistencyNotes: string[];
  findingsStored: number;
  pipelineSteps: PipelineStep[];
}

export interface PipelineStep {
  step: "retrieve" | "review" | "reconcile" | "store";
  durationMs: number;
  status: "success" | "skipped" | "error";
  detail?: string;
}

// ---- Agent ----

/**
 * Run the full compound review pipeline.
 *
 * The retrieval step is non-blocking: if Pinecone is not configured
 * or unreachable, the agent falls back to a single-pass review.
 * This means the app works out of the box without Pinecone,
 * and vector retrieval is a progressive enhancement.
 */
export async function runCompoundReview(
  code: string,
  language: SupportedLanguage,
  difficulty: DifficultyLevel
): Promise<AgentResult> {
  const pipelineSteps: PipelineStep[] = [];
  let pastFindings: SimilarFinding[] = [];
  let consistencyNotes: string[] = [];
  let findingsStored = 0;

  // ---- Step 1: RETRIEVE past findings ----
  const retrieveStart = Date.now();
  try {
    pastFindings = await retrieveSimilarFindings(code, language, 5);
    pipelineSteps.push({
      step: "retrieve",
      durationMs: Date.now() - retrieveStart,
      status: "success",
      detail: `Found ${pastFindings.length} similar past findings`,
    });
  } catch (err) {
    pipelineSteps.push({
      step: "retrieve",
      durationMs: Date.now() - retrieveStart,
      status: "error",
      detail: err instanceof Error ? err.message : "Unknown error",
    });
    // Non-fatal — continue without past context
  }

  // ---- Step 2: REVIEW with primary AI ----
  const reviewStart = Date.now();
  let review: ReviewResult;
  try {
    review = await reviewCode(code, language, difficulty);
    pipelineSteps.push({
      step: "review",
      durationMs: Date.now() - reviewStart,
      status: "success",
      detail: `${review.issues.length} issues found, score ${review.overallScore}`,
    });
  } catch (err) {
    pipelineSteps.push({
      step: "review",
      durationMs: Date.now() - reviewStart,
      status: "error",
      detail: err instanceof Error ? err.message : "Unknown error",
    });
    throw err; // This one IS fatal — can't continue without a review
  }

  // ---- Step 3: RECONCILE for consistency ----
  const reconcileStart = Date.now();
  if (pastFindings.length > 0 && review.issues.length > 0) {
    try {
      consistencyNotes = await reconcileFindings(
        review.issues,
        pastFindings,
        language,
        difficulty
      );
      pipelineSteps.push({
        step: "reconcile",
        durationMs: Date.now() - reconcileStart,
        status: "success",
        detail: `${consistencyNotes.length} consistency notes`,
      });
    } catch (err) {
      pipelineSteps.push({
        step: "reconcile",
        durationMs: Date.now() - reconcileStart,
        status: "error",
        detail: err instanceof Error ? err.message : "Unknown error",
      });
      // Non-fatal — return the review as-is
    }
  } else {
    pipelineSteps.push({
      step: "reconcile",
      durationMs: 0,
      status: "skipped",
      detail: pastFindings.length === 0
        ? "No past findings to reconcile against"
        : "No new issues to reconcile",
    });
  }

  // ---- Step 4: STORE new findings ----
  const storeStart = Date.now();
  try {
    const findings: StoredFinding[] = review.issues.map((issue) => ({
      id: uuidv4(),
      type: issue.type,
      severity: issue.severity,
      title: issue.title,
      explanation: issue.explanation,
      suggestion: issue.suggestion,
      language,
      codeSnippet: extractRelevantSnippet(code, issue.line),
      reviewedAt: new Date().toISOString(),
    }));

    const result = await storeFindings(findings);
    findingsStored = result.stored;
    pipelineSteps.push({
      step: "store",
      durationMs: Date.now() - storeStart,
      status: "success",
      detail: `Stored ${findingsStored} findings`,
    });
  } catch (err) {
    pipelineSteps.push({
      step: "store",
      durationMs: Date.now() - storeStart,
      status: "error",
      detail: err instanceof Error ? err.message : "Unknown error",
    });
    // Non-fatal
  }

  return {
    review,
    pastFindingsUsed: pastFindings.length,
    consistencyNotes,
    findingsStored,
    pipelineSteps,
  };
}

/**
 * Reconcile new findings against past findings for consistency.
 * Uses a second LLM call to compare and produce notes.
 *
 * Examples of consistency issues this catches:
 * - "You flagged X as HIGH severity before, but it's MEDIUM now"
 * - "This is the same pattern as finding Y — same suggestion applies"
 * - "You previously recommended approach A, but now suggest B"
 */
async function reconcileFindings(
  currentIssues: ReviewIssue[],
  pastFindings: SimilarFinding[],
  language: string,
  difficulty: DifficultyLevel
): Promise<string[]> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });

  const currentSummary = currentIssues
    .map(
      (issue, i) =>
        `${i + 1}. [${issue.severity.toUpperCase()} ${issue.type}] ${issue.title}: ${issue.explanation}`
    )
    .join("\n");

  const pastSummary = pastFindings
    .map(
      (pf, i) =>
        `${i + 1}. [${pf.finding.severity.toUpperCase()} ${pf.finding.type}] ${pf.finding.title}: ${pf.finding.explanation} (similarity: ${(pf.score * 100).toFixed(0)}%)`
    )
    .join("\n");

  const message = await client.messages.create({
    model: "claude-sonnet-5",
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

  const textBlock = message.content.find((b) => b.type === "text");
  if (!textBlock || textBlock.type !== "text") return [];

  try {
    let cleaned = textBlock.text.trim();
    if (cleaned.startsWith("```")) {
      cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "");
    }
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string");
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Extract a relevant code snippet around a line number.
 * Used when storing findings — we store the surrounding context,
 * not the entire file.
 */
function extractRelevantSnippet(
  code: string,
  line?: number | null,
  contextLines: number = 5
): string {
  if (!line) {
    // No line number — take the first 10 lines
    return code.split("\n").slice(0, 10).join("\n");
  }

  const lines = code.split("\n");
  const start = Math.max(0, line - contextLines - 1);
  const end = Math.min(lines.length, line + contextLines);

  return lines.slice(start, end).join("\n");
}