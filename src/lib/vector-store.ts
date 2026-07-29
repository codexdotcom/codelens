// src/lib/vector-store.ts
// Vector storage layer using Pinecone.
// Stores past review findings as embeddings so the compound agent
// can retrieve similar past issues and stay consistent across runs.
//
// Each vector represents a single review finding (not the whole review).
// Metadata carries the structured finding so retrieval is immediately useful
// without a second lookup.

import { Pinecone } from "@pinecone-database/pinecone";

// ---- Types ----

export interface StoredFinding {
  id: string;
  type: "bug" | "style" | "performance" | "security";
  severity: "low" | "medium" | "high" | "critical";
  title: string;
  explanation: string;
  suggestion: string;
  language: string;
  codeSnippet: string;
  reviewedAt: string;
}

export interface SimilarFinding {
  finding: StoredFinding;
  score: number;
}

// ---- Singleton client ----

let pineconeClient: Pinecone | null = null;

function getPinecone(): Pinecone {
  if (!pineconeClient) {
    const apiKey = process.env.PINECONE_API_KEY;
    if (!apiKey) {
      throw new Error("PINECONE_API_KEY is not set");
    }
    pineconeClient = new Pinecone({ apiKey });
  }
  return pineconeClient;
}

/**
 * Generate an embedding for a text string using Voyage AI's
 * code embedding model. Falls back to a deterministic hash-based
 * embedding if the API is unavailable.
 */
async function generateEmbedding(text: string): Promise<number[]> {
  try {
    const response = await fetch("https://api.voyageai.com/v1/embeddings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.VOYAGE_API_KEY || process.env.ANTHROPIC_API_KEY}`,
      },
      body: JSON.stringify({
        model: "voyage-code-3",
        input: [text.substring(0, 4000)],
        input_type: "document",
      }),
    });

    if (response.ok) {
      const data = await response.json();
      return data.data[0].embedding;
    }

    console.warn("[vector-store] Voyage API unavailable, using fallback embedding");
    return fallbackEmbedding(text);
  } catch (err) {
    console.warn("[vector-store] Embedding generation failed, using fallback:", err);
    return fallbackEmbedding(text);
  }
}

/**
 * Deterministic fallback embedding using character frequency analysis.
 * NOT a real semantic embedding — only used when the Voyage API is unavailable.
 * Produces a 1024-dim vector so it matches the Pinecone index dimensionality.
 */
function fallbackEmbedding(text: string): number[] {
  const dim = 1024;
  const vec = new Array(dim).fill(0);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    vec[code % dim] += 1;
    vec[(code * 7 + i) % dim] += 0.5;
  }
  const norm = Math.sqrt(vec.reduce((sum: number, v: number) => sum + v * v, 0)) || 1;
  return vec.map((v: number) => v / norm);
}

/**
 * Build the text string that gets embedded for a finding.
 */
function buildEmbeddingText(finding: {
  type: string;
  title: string;
  explanation: string;
  codeSnippet: string;
  language: string;
}): string {
  return [
    `[${finding.type}] ${finding.title}`,
    `Language: ${finding.language}`,
    finding.explanation,
    `Code: ${finding.codeSnippet}`,
  ].join("\n");
}

// ---- Public API ----

/**
 * Store multiple findings from a review in the vector store.
 */
export async function storeFindings(
  findings: StoredFinding[]
): Promise<{ stored: number }> {
  if (findings.length === 0) return { stored: 0 };

  const indexName = process.env.PINECONE_INDEX || "codelens-reviews";

  try {
    const pc = getPinecone();
    const index = pc.index(indexName);

    const records = await Promise.all(
      findings.map(async (finding) => {
        const text = buildEmbeddingText(finding);
        const values = await generateEmbedding(text);

        return {
          id: finding.id,
          values,
          metadata: {
            type: finding.type,
            severity: finding.severity,
            title: finding.title,
            explanation: finding.explanation.substring(0, 500),
            suggestion: finding.suggestion.substring(0, 500),
            language: finding.language,
            codeSnippet: finding.codeSnippet.substring(0, 500),
            reviewedAt: finding.reviewedAt,
          },
        };
      })
    );

    // Upsert in batches of 100 (Pinecone limit)
    for (let i = 0; i < records.length; i += 100) {
      const batch = records.slice(i, i + 100);
      await index.upsert({ records: batch });
    }

    return { stored: records.length };
  } catch (err) {
    console.error("[vector-store] Failed to store findings:", err);
    return { stored: 0 };
  }
}

/**
 * Retrieve past findings similar to a given code snippet.
 */
export async function retrieveSimilarFindings(
  code: string,
  language: string,
  topK: number = 5
): Promise<SimilarFinding[]> {
  const indexName = process.env.PINECONE_INDEX || "codelens-reviews";

  try {
    const pc = getPinecone();
    const index = pc.index(indexName);

    const queryText = `Language: ${language}\nCode: ${code.substring(0, 2000)}`;
    const queryVector = await generateEmbedding(queryText);

    const results = await index.query({
      vector: queryVector,
      topK,
      includeMetadata: true,
    });

    return (results.matches || [])
      .filter((match) => match.score && match.score > 0.7)
      .map((match) => ({
        finding: {
          id: match.id,
          type: (match.metadata?.type as StoredFinding["type"]) || "bug",
          severity: (match.metadata?.severity as StoredFinding["severity"]) || "low",
          title: (match.metadata?.title as string) || "",
          explanation: (match.metadata?.explanation as string) || "",
          suggestion: (match.metadata?.suggestion as string) || "",
          language: (match.metadata?.language as string) || language,
          codeSnippet: (match.metadata?.codeSnippet as string) || "",
          reviewedAt: (match.metadata?.reviewedAt as string) || "",
        },
        score: match.score || 0,
      }));
  } catch (err) {
    console.error("[vector-store] Retrieval failed:", err);
    return [];
  }
}

/**
 * Check if the vector store is configured and reachable.
 */
export async function checkVectorStoreHealth(): Promise<{
  configured: boolean;
  reachable: boolean;
  indexName: string;
}> {
  const indexName = process.env.PINECONE_INDEX || "codelens-reviews";
  const configured = !!process.env.PINECONE_API_KEY;

  if (!configured) {
    return { configured: false, reachable: false, indexName };
  }

  try {
    const pc = getPinecone();
    const indexes = await pc.listIndexes();
    const exists = indexes.indexes?.some((idx) => idx.name === indexName) || false;
    return { configured: true, reachable: exists, indexName };
  } catch {
    return { configured: true, reachable: false, indexName };
  }
}