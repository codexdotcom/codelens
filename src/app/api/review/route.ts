// src/app/api/review/route.ts
// POST /api/review — runs the compound review pipeline
//
// Pipeline: retrieve → review → reconcile → store
// Security: rate limiting, schema validation, input sanitization

import { NextRequest, NextResponse } from "next/server";
import { codeReviewSchema, sanitizeCode } from "@/lib/validation";
import { rateLimiter } from "@/lib/rate-limiter";
import { runCompoundReview } from "@/lib/compound-agent";
import { z } from "zod";

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

function securityHeaders(): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "X-XSS-Protection": "1; mode=block",
    "Cache-Control": "no-store, no-cache, must-revalidate",
  };
}

export async function POST(request: NextRequest) {
  const headers = securityHeaders();

  try {
    // ---- Rate Limiting ----
    const clientIp = getClientIp(request);
    const rateResult = rateLimiter.check(clientIp);

    headers["X-RateLimit-Remaining"] = String(rateResult.remaining);
    headers["X-RateLimit-Reset"] = String(Math.ceil(rateResult.resetMs / 1000));

    if (!rateResult.allowed) {
      const retryAfter = Math.ceil(rateResult.resetMs / 1000);
      headers["Retry-After"] = String(retryAfter);
      return NextResponse.json(
        {
          error: "Too many requests. Please wait before trying again.",
          retryAfterSeconds: retryAfter,
          rateLimit: {
            remaining: 0,
            resetInSeconds: retryAfter,
          },
        },
        { status: 429, headers }
      );
    }

    // ---- Content-Type ----
    const contentType = request.headers.get("content-type");
    if (!contentType?.includes("application/json")) {
      return NextResponse.json(
        { error: "Content-Type must be application/json" },
        { status: 415, headers }
      );
    }

    // ---- Parse Body ----
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON in request body" },
        { status: 400, headers }
      );
    }

    // ---- Validate ----
    const validated = codeReviewSchema.parse(body);
    const sanitizedCode = sanitizeCode(validated.code);

    // ---- Run Compound Agent ----
    const agentResult = await runCompoundReview(
      sanitizedCode,
      validated.language,
      validated.difficulty
    );

    return NextResponse.json(
      {
        success: true,
        data: agentResult.review,
        agent: {
          pastFindingsUsed: agentResult.pastFindingsUsed,
          consistencyNotes: agentResult.consistencyNotes,
          findingsStored: agentResult.findingsStored,
          pipeline: agentResult.pipelineSteps,
        },
        rateLimit: {
          remaining: rateResult.remaining,
          resetInSeconds: Math.ceil(rateResult.resetMs / 1000),
        },
      },
      { status: 200, headers }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      const issues = error.issues || [];
      const fieldErrors = issues.map((issue: z.ZodIssue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }));
      return NextResponse.json(
        { error: "Validation failed", details: fieldErrors },
        { status: 400, headers }
      );
    }

    console.error("[/api/review] Internal error:", {
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    return NextResponse.json(
      { error: "An internal error occurred. Please try again later." },
      { status: 500, headers }
    );
  }
}

export async function GET() {
  return NextResponse.json(
    { error: "Method not allowed. Use POST." },
    { status: 405, headers: securityHeaders() }
  );
}