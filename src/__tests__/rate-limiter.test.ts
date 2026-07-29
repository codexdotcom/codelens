import { RateLimiter } from "@/lib/rate-limiter";

// autoCleanup is off so tests don't leave an interval behind.
const newLimiter = (maxRequests: number, windowMs: number) =>
  new RateLimiter(maxRequests, windowMs, { autoCleanup: false });

describe("RateLimiter", () => {
  it("allows requests under the limit", () => {
    const limiter = newLimiter(5, 60_000);
    for (let i = 0; i < 5; i++) {
      const result = limiter.check("user-1");
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(4 - i);
    }
  });

  it("blocks requests over the limit", () => {
    const limiter = newLimiter(3, 60_000);
    limiter.check("user-1");
    limiter.check("user-1");
    limiter.check("user-1");

    const result = limiter.check("user-1");
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it("tracks limits per key independently", () => {
    const limiter = newLimiter(2, 60_000);
    limiter.check("user-1");
    limiter.check("user-1");

    expect(limiter.check("user-1").allowed).toBe(false);
    expect(limiter.check("user-2").allowed).toBe(true);
  });

  it("returns resetMs when rate limited", () => {
    const limiter = newLimiter(1, 60_000);
    limiter.check("user-1");

    const result = limiter.check("user-1");
    expect(result.allowed).toBe(false);
    expect(result.resetMs).toBeGreaterThan(0);
    expect(result.resetMs).toBeLessThanOrEqual(60_000);
  });

  it("handles single-request limit", () => {
    const limiter = newLimiter(1, 1000);
    expect(limiter.check("user-1").allowed).toBe(true);
    expect(limiter.check("user-1").allowed).toBe(false);
  });

  it("allows requests again once the window has passed", () => {
    jest.useFakeTimers();
    try {
      const limiter = newLimiter(1, 1000);
      expect(limiter.check("user-1").allowed).toBe(true);
      expect(limiter.check("user-1").allowed).toBe(false);

      jest.advanceTimersByTime(1001);
      expect(limiter.check("user-1").allowed).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it("drops keys whose requests have aged out", () => {
    jest.useFakeTimers();
    try {
      const limiter = newLimiter(1, 1000);
      limiter.check("user-1");

      jest.advanceTimersByTime(1001);
      limiter.cleanup();

      expect(limiter.check("user-1").allowed).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
