import { NextResponse } from "next/server";
import { rateLimitConfig } from "@/lib/rate-limiter";
import { checkVectorStoreHealth } from "@/lib/vector-store";

export const dynamic = "force-dynamic";

function vectorStoreStatus(configured: boolean, reachable: boolean): string {
  if (reachable) return "connected";
  return configured ? "unreachable" : "not_configured";
}

export async function GET() {
  const startedAt = Date.now();
  const anthropicConfigured = !!process.env.ANTHROPIC_API_KEY;

  let vectorStore = { configured: false, reachable: false, indexName: "" };
  try {
    vectorStore = await checkVectorStoreHealth();
  } catch {
    // A vector-store outage degrades the service but does not break it.
  }

  return NextResponse.json(
    {
      status: anthropicConfigured ? "healthy" : "degraded",
      timestamp: new Date().toISOString(),
      responseTimeMs: Date.now() - startedAt,
      subsystems: {
        anthropic: {
          status: anthropicConfigured ? "configured" : "missing",
        },
        vectorStore: {
          status: vectorStoreStatus(vectorStore.configured, vectorStore.reachable),
          index: vectorStore.indexName,
        },
        rateLimiter: {
          status: "active",
          maxRequests: rateLimitConfig.maxRequests,
          windowMs: rateLimitConfig.windowMs,
        },
      },
    },
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}
