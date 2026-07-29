import { intFromEnv } from "./env";

const CLEANUP_INTERVAL_MS = 60_000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetMs: number;
}

/**
 * Sliding-window rate limiter keyed by client IP.
 *
 * State is per-instance and in-memory, which is enough for a single node.
 * A multi-instance deployment would need a shared store such as Redis.
 */
export class RateLimiter {
  private store = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    { autoCleanup = true }: { autoCleanup?: boolean } = {}
  ) {
    if (autoCleanup) this.startCleanup();
  }

  check(key: string): RateLimitResult {
    const now = Date.now();
    const windowStart = now - this.windowMs;
    const timestamps = (this.store.get(key) ?? []).filter((t) => t > windowStart);

    if (timestamps.length >= this.maxRequests) {
      this.store.set(key, timestamps);
      const resetMs = timestamps[0] + this.windowMs - now;
      return { allowed: false, remaining: 0, resetMs: Math.max(resetMs, 0) };
    }

    timestamps.push(now);
    this.store.set(key, timestamps);

    return {
      allowed: true,
      remaining: this.maxRequests - timestamps.length,
      resetMs: this.windowMs,
    };
  }

  /** Drop keys whose requests have all aged out of the window. */
  cleanup(): void {
    const windowStart = Date.now() - this.windowMs;

    for (const [key, timestamps] of Array.from(this.store.entries())) {
      const active = timestamps.filter((t) => t > windowStart);
      if (active.length === 0) {
        this.store.delete(key);
      } else {
        this.store.set(key, active);
      }
    }
  }

  private startCleanup(): void {
    const timer: unknown = setInterval(() => this.cleanup(), CLEANUP_INTERVAL_MS);
    // Never hold the process open just to run cleanup.
    if (timer && typeof timer === "object" && "unref" in timer) {
      (timer as { unref: () => void }).unref();
    }
  }
}

export const rateLimitConfig = {
  maxRequests: intFromEnv("RATE_LIMIT_MAX_REQUESTS", 10),
  windowMs: intFromEnv("RATE_LIMIT_WINDOW_MS", 60_000),
};

export const rateLimiter = new RateLimiter(
  rateLimitConfig.maxRequests,
  rateLimitConfig.windowMs
);
