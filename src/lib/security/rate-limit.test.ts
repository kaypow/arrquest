import { beforeEach, describe, expect, it } from "vitest";
import { checkRateLimit, getClientIp, resetRateLimits } from "./rate-limit";

describe("rate limiting & reverse-proxy IP extraction", () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it("extracts client IP from X-Forwarded-For chain", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.5, 192.168.1.1" });
    expect(getClientIp(headers)).toBe("203.0.113.5");
  });

  it("blocks requests exceeding the window limit and resets after window expires", () => {
    const now = 1_000_000;
    const r1 = checkRateLimit({ key: "pin:1.2.3.4", limit: 2, windowMs: 60_000, now });
    const r2 = checkRateLimit({ key: "pin:1.2.3.4", limit: 2, windowMs: 60_000, now: now + 100 });
    const r3 = checkRateLimit({ key: "pin:1.2.3.4", limit: 2, windowMs: 60_000, now: now + 200 });

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    expect(r3.retryAfterSeconds).toBeGreaterThan(0);

    const r4 = checkRateLimit({
      key: "pin:1.2.3.4",
      limit: 2,
      windowMs: 60_000,
      now: now + 61_000,
    });
    expect(r4.allowed).toBe(true);
  });
});
