import { test, expect, beforeEach } from "vitest";
import { allowGlobal, resetPublicLimiter } from "@/server/public-limiter";

beforeEach(resetPublicLimiter);

test("allows up to max per window then blocks, then recovers", () => {
  for (let i = 0; i < 30; i++) expect(allowGlobal("submit", 30, 600_000, 1000)).toBe(true);
  expect(allowGlobal("submit", 30, 600_000, 1000)).toBe(false);
  expect(allowGlobal("other", 30, 600_000, 1000)).toBe(true);
  expect(allowGlobal("submit", 30, 600_000, 1000 + 600_001)).toBe(true);
});
