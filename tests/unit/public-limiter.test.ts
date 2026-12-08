import { test, expect, beforeEach } from "vitest";
import { allowGlobal, resetPublicLimiter } from "@/server/public-limiter";

beforeEach(resetPublicLimiter);

test("allows up to max per window then blocks, then recovers", () => {
  for (let i = 0; i < 30; i++) expect(allowGlobal("submit", 30, 600_000, 1000)).toBe(true);
  expect(allowGlobal("submit", 30, 600_000, 1000)).toBe(false);
  expect(allowGlobal("other", 30, 600_000, 1000)).toBe(true);
  expect(allowGlobal("submit", 30, 600_000, 1000 + 600_001)).toBe(true);
});

test("status page bucket: 600 per 10 minutes, 601st refused", () => {
  resetPublicLimiter();
  for (let i = 0; i < 600; i++) expect(allowGlobal("status-page", 600, 600_000, 1000)).toBe(true);
  expect(allowGlobal("status-page", 600, 600_000, 1000)).toBe(false);
});
