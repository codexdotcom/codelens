// src/__tests__/compound-agent.test.ts
// Integration-style tests for the compound agent pipeline.
// These test the orchestration logic without hitting real APIs.

// Mock the dependencies
jest.mock("@/lib/ai-reviewer", () => ({
  reviewCode: jest.fn(),
}));

jest.mock("@/lib/vector-store", () => ({
  retrieveSimilarFindings: jest.fn(),
  storeFindings: jest.fn(),
}));

import { runCompoundReview } from "@/lib/compound-agent";
import { reviewCode } from "@/lib/ai-reviewer";
import { retrieveSimilarFindings, storeFindings } from "@/lib/vector-store";

const mockReviewCode = reviewCode as jest.MockedFunction<typeof reviewCode>;
const mockRetrieve = retrieveSimilarFindings as jest.MockedFunction<typeof retrieveSimilarFindings>;
const mockStore = storeFindings as jest.MockedFunction<typeof storeFindings>;

describe("runCompoundReview", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.ANTHROPIC_API_KEY = "test-key";
  });

  const mockReview = {
    summary: "Decent code with a few issues",
    issues: [
      {
        type: "bug" as const,
        severity: "high" as const,
        line: 5,
        title: "Null reference",
        explanation: "Variable may be null",
        suggestion: "Add a null check",
        fixedCode: "if (x != null) { ... }",
      },
    ],
    overallScore: 72,
    languageDetected: "python",
  };

  it("runs the full pipeline when vector store is available", async () => {
    mockRetrieve.mockResolvedValue([]);
    mockReviewCode.mockResolvedValue(mockReview);
    mockStore.mockResolvedValue({ stored: 1 });

    const result = await runCompoundReview("x = None\nprint(x.y)", "python", "beginner");

    expect(result.review).toEqual(mockReview);
    expect(result.pipelineSteps).toHaveLength(4);
    expect(result.pipelineSteps[0].step).toBe("retrieve");
    expect(result.pipelineSteps[1].step).toBe("review");
    expect(result.pipelineSteps[2].step).toBe("reconcile");
    expect(result.pipelineSteps[3].step).toBe("store");
  });

  it("still works when vector store fails", async () => {
    mockRetrieve.mockRejectedValue(new Error("Pinecone down"));
    mockReviewCode.mockResolvedValue(mockReview);
    mockStore.mockRejectedValue(new Error("Pinecone down"));

    const result = await runCompoundReview("x = 1", "python", "beginner");

    // Review should still succeed
    expect(result.review).toEqual(mockReview);
    expect(result.pipelineSteps.find((s) => s.step === "retrieve")?.status).toBe("error");
    expect(result.pipelineSteps.find((s) => s.step === "review")?.status).toBe("success");
    expect(result.pipelineSteps.find((s) => s.step === "store")?.status).toBe("error");
  });

  it("throws when the primary review fails", async () => {
    mockRetrieve.mockResolvedValue([]);
    mockReviewCode.mockRejectedValue(new Error("API key invalid"));

    await expect(
      runCompoundReview("x = 1", "python", "beginner")
    ).rejects.toThrow("API key invalid");
  });

  it("skips reconciliation when no past findings exist", async () => {
    mockRetrieve.mockResolvedValue([]);
    mockReviewCode.mockResolvedValue(mockReview);
    mockStore.mockResolvedValue({ stored: 1 });

    const result = await runCompoundReview("x = 1", "python", "beginner");

    const reconcileStep = result.pipelineSteps.find((s) => s.step === "reconcile");
    expect(reconcileStep?.status).toBe("skipped");
  });

  it("records timing for each step", async () => {
    mockRetrieve.mockResolvedValue([]);
    mockReviewCode.mockResolvedValue(mockReview);
    mockStore.mockResolvedValue({ stored: 1 });

    const result = await runCompoundReview("x = 1", "python", "beginner");

    for (const step of result.pipelineSteps) {
      expect(typeof step.durationMs).toBe("number");
      expect(step.durationMs).toBeGreaterThanOrEqual(0);
    }
  });
});