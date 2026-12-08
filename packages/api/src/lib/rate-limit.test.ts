import { describe, expect, it } from "bun:test";
import { checkRateLimit, resetRateLimitsForTest } from "./rate-limit";

describe("Sliding-window rate limiter", () => {
  it("allows up to limit requests and blocks subsequent ones until window expires", () => {
    resetRateLimitsForTest();
    const t0 = 1_700_000_000_000;

    expect(checkRateLimit("login:1.2.3.4", 3, 60_000, t0).allowed).toBe(true);
    expect(checkRateLimit("login:1.2.3.4", 3, 60_000, t0 + 100).allowed).toBe(true);
    const third = checkRateLimit("login:1.2.3.4", 3, 60_000, t0 + 200);
    expect(third.allowed).toBe(true);
    expect(third.remaining).toBe(0);

    const fourth = checkRateLimit("login:1.2.3.4", 3, 60_000, t0 + 300);
    expect(fourth.allowed).toBe(false);
    expect(fourth.retryAfterSeconds).toBe(60);

    // Different IP is isolated
    expect(checkRateLimit("login:5.6.7.8", 3, 60_000, t0 + 300).allowed).toBe(true);

    // Window slides past t0
    expect(checkRateLimit("login:1.2.3.4", 3, 60_000, t0 + 60_001).allowed).toBe(true);
  });
});
