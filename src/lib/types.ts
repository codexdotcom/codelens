export type IssueType = "bug" | "style" | "performance" | "security";

export type IssueSeverity = "low" | "medium" | "high" | "critical";

export interface ReviewIssue {
  type: IssueType;
  severity: IssueSeverity;
  line?: number;
  title: string;
  explanation: string;
  suggestion: string;
  fixedCode?: string;
}

export interface ReviewResult {
  summary: string;
  issues: ReviewIssue[];
  overallScore: number;
  languageDetected: string;
}

export type PipelineStepName = "retrieve" | "review" | "reconcile" | "store";

export type PipelineStepStatus = "success" | "skipped" | "error";

export interface PipelineStep {
  step: PipelineStepName;
  durationMs: number;
  status: PipelineStepStatus;
  detail?: string;
}

export interface AgentResult {
  review: ReviewResult;
  pastFindingsUsed: number;
  consistencyNotes: string[];
  findingsStored: number;
  pipelineSteps: PipelineStep[];
}

/** A single review finding persisted in the vector store. */
export interface StoredFinding {
  id: string;
  type: IssueType;
  severity: IssueSeverity;
  title: string;
  explanation: string;
  suggestion: string;
  language: string;
  codeSnippet: string;
  reviewedAt: string;
}

/** A stored finding returned by a similarity search, with its match score. */
export interface SimilarFinding {
  finding: StoredFinding;
  score: number;
}
