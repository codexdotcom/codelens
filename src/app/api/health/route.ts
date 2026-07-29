// src/app/api/health/route.ts
// GET /api/health — system health check
// Returns status of all subsystems: API, rate limiter, vector store

import { NextResponse } from "next/server";
import { checkVectorStoreHealth } from "@/lib/vector-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const startTime = Date.now();

  // Check Anthropic API key
  const anthropicConfigured = !!process.env.ANTHROPIC_API_KEY;

  // Check vector store
  let vectorStore = { configured: false, reachable: false, indexName: "" };
  try {
    vectorStore = await checkVectorStoreHealth();
  } catch {
    // non-fatal
  }

  const status = anthropicConfigured ? "healthy" : "degraded";

  return NextResponse.json(
    {
      status,
      timestamp: new Date().toISOString(),
      responseTimeMs: Date.now() - startTime,
      subsystems: {
        anthropic: {
          status: anthropicConfigured ? "configured" : "missing",
        },
        vectorStore: {
          status: vectorStore.reachable
            ? "connected"
            : vectorStore.configured
              ? "unreachable"
              : "not_configured",
          index: vectorStore.indexName,
        },
        rateLimiter: {
          status: "active",
          maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || "10", 10),
          windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || "60000", 10),
        },
      },
    },
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }
  );
}