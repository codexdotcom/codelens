// Vector storage layer for past review findings.
//
// Each vector is a single finding rather than a whole review, and the finding
// itself is carried in the vector metadata so a similarity search returns
// something immediately usable without a second lookup.

import { Pinecone } from "@pinecone-database/pinecone";
import type { SimilarFinding, StoredFinding } from "./types";

export type { SimilarFinding, StoredFinding };

const EMBEDDING_DIMENSIONS = 1024;
const EMBEDDING_MODEL = "voyage-code-3";
const UPSERT_BATCH_SIZE = 100;
const MIN_SIMILARITY = 0.7;
const METADATA_FIELD_LIMIT = 500;

export function getIndexName(): string {
  return process.env.PINECONE_INDEX || "codelens-reviews";
}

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
 * Embed text with Voyage AI's code embedding model, falling back to a
 * deterministic local embedding when no key is configured or the API fails.
 */
async function generateEmbedding(text: string): Promise<number[]> {
  const apiKey = process.env.VOYAGE_API_KEY;
  if (!apiKey) return fallbackEmbedding(text);

  try {
    const response = await fetch("https://api.voyageai.com/v1/embeddings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: [text.substring(0, 4000)],
        input_type: "document",
      }),
    });

    if (!response.ok) {
      console.warn("[vector-store] Voyage API unavailable, using fallback embedding");
      return fallbackEmbedding(text);
    }

    const data = (await response.json()) as { data?: Array<{ embedding?: number[] }> };
    const embedding = data.data?.[0]?.embedding;
    if (!Array.isArray(embedding)) {
      console.warn("[vector-store] Unexpected Voyage response, using fallback embedding");
      return fallbackEmbedding(text);
    }
    return embedding;
  } catch (err) {
    console.warn("[vector-store] Embedding generation failed, using fallback:", err);
    return fallbackEmbedding(text);
  }
}

/**
 * Character-frequency embedding used when Voyage is unavailable. It is not
 * semantic — it only keeps the pipeline running, and matches the index
 * dimensionality so vectors stay compatible.
 */
function fallbackEmbedding(text: string): number[] {
  const vec = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  for (let i = 0; i < text.length; i++) {
    const charCode = text.charCodeAt(i);
    vec[charCode % EMBEDDING_DIMENSIONS] += 1;
    vec[(charCode * 7 + i) % EMBEDDING_DIMENSIONS] += 0.5;
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
}

function buildEmbeddingText(finding: StoredFinding): string {
  return [
    `[${finding.type}] ${finding.title}`,
    `Language: ${finding.language}`,
    finding.explanation,
    `Code: ${finding.codeSnippet}`,
  ].join("\n");
}

export async function storeFindings(
  findings: StoredFinding[]
): Promise<{ stored: number }> {
  if (findings.length === 0) return { stored: 0 };

  try {
    const index = getPinecone().index(getIndexName());

    const records = await Promise.all(
      findings.map(async (finding) => ({
        id: finding.id,
        values: await generateEmbedding(buildEmbeddingText(finding)),
        metadata: {
          type: finding.type,
          severity: finding.severity,
          title: finding.title,
          explanation: finding.explanation.substring(0, METADATA_FIELD_LIMIT),
          suggestion: finding.suggestion.substring(0, METADATA_FIELD_LIMIT),
          language: finding.language,
          codeSnippet: finding.codeSnippet.substring(0, METADATA_FIELD_LIMIT),
          reviewedAt: finding.reviewedAt,
        },
      }))
    );

    for (let i = 0; i < records.length; i += UPSERT_BATCH_SIZE) {
      await index.upsert({ records: records.slice(i, i + UPSERT_BATCH_SIZE) });
    }

    return { stored: records.length };
  } catch (err) {
    console.error("[vector-store] Failed to store findings:", err);
    return { stored: 0 };
  }
}

export async function retrieveSimilarFindings(
  code: string,
  language: string,
  topK: number = 5
): Promise<SimilarFinding[]> {
  try {
    const index = getPinecone().index(getIndexName());
    const queryText = `Language: ${language}\nCode: ${code.substring(0, 2000)}`;

    const results = await index.query({
      vector: await generateEmbedding(queryText),
      topK,
      includeMetadata: true,
    });

    return (results.matches || [])
      .filter((match) => match.score !== undefined && match.score > MIN_SIMILARITY)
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

export async function checkVectorStoreHealth(): Promise<{
  configured: boolean;
  reachable: boolean;
  indexName: string;
}> {
  const indexName = getIndexName();

  if (!process.env.PINECONE_API_KEY) {
    return { configured: false, reachable: false, indexName };
  }

  try {
    const { indexes } = await getPinecone().listIndexes();
    return {
      configured: true,
      reachable: indexes?.some((index) => index.name === indexName) || false,
      indexName,
    };
  } catch {
    return { configured: true, reachable: false, indexName };
  }
}
