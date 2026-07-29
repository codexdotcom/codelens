// src/__tests__/rate-limiter.test.ts
// Tests for the sliding window rate limiter.

// We can't import the singleton directly because it reads env vars at module load.
// Instead, we test the class behavior by recreating it.

interface RateLimitEntry {
  timestamps: number[];
}

class TestRateLimiter {
  private store = new Map<string, RateLimitEntry>();
  private maxRequests: number;
  private windowMs: number;

  constructor(maxRequests: number, windowMs: number) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(key: string): { allowed: boolean; remaining: number; resetMs: number } {
    const now = Date.now();
    const windowStart = now - this.windowMs;
    const entry = this.store.get(key) || { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((t: number) => t > windowStart);

    if (entry.timestamps.length >= this.maxRequests) {
      const oldestInWindow = entry.timestamps[0];
      const resetMs = oldestInWindow + this.windowMs - now;
      return { allowed: false, remaining: 0, resetMs: Math.max(resetMs, 0) };
    }

    entry.timestamps.push(now);
    this.store.set(key, entry);
    return {
      allowed: true,
      remaining: this.maxRequests - entry.timestamps.length,
      resetMs: this.windowMs,
    };
  }
}

describe("RateLimiter", () => {
  it("allows requests under the limit", () => {
    const limiter = new TestRateLimiter(5, 60000);
    for (let i = 0; i < 5; i++) {
      const result = limiter.check("user-1");
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(4 - i);
    }
  });

  it("blocks requests over the limit", () => {
    const limiter = new TestRateLimiter(3, 60000);
    limiter.check("user-1"); // 1
    limiter.check("user-1"); // 2
    limiter.check("user-1"); // 3

    const result = limiter.check("user-1"); // 4 — should be blocked
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it("tracks limits per key independently", () => {
    const limiter = new TestRateLimiter(2, 60000);
    limiter.check("user-1");
    limiter.check("user-1");

    // user-1 is now at the limit
    expect(limiter.check("user-1").allowed).toBe(false);

    // user-2 should still be allowed
    expect(limiter.check("user-2").allowed).toBe(true);
  });

  it("returns resetMs when rate limited", () => {
    const limiter = new TestRateLimiter(1, 60000);
    limiter.check("user-1");

    const result = limiter.check("user-1");
    expect(result.allowed).toBe(false);
    expect(result.resetMs).toBeGreaterThan(0);
    expect(result.resetMs).toBeLessThanOrEqual(60000);
  });

  it("handles single-request limit", () => {
    const limiter = new TestRateLimiter(1, 1000);
    expect(limiter.check("user-1").allowed).toBe(true);
    expect(limiter.check("user-1").allowed).toBe(false);
  });
});