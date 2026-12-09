import { test, expect } from "vitest";
import { quoteNeedsCustomer, applyDecision } from "@/domain/approval";

const fresh = { decision: null, decidedBy: null, decidedAt: null } as const;

test("auto-approve under limit", () => {
  expect(quoteNeedsCustomer(5000, 8000)).toBe(false);
  expect(quoteNeedsCustomer(8000, 8000)).toBe(false);
  expect(quoteNeedsCustomer(9000, 8000)).toBe(true);
  expect(quoteNeedsCustomer(1, null)).toBe(true);
});

test("auto-approve limit is cumulative across extras on the ticket", () => {
  expect(quoteNeedsCustomer(5000, 5000, 0)).toBe(false);
  expect(quoteNeedsCustomer(5000, 5000, 5000)).toBe(true);
  expect(quoteNeedsCustomer(2000, 5000, 3000)).toBe(false);
  expect(quoteNeedsCustomer(2001, 5000, 3000)).toBe(true);
});

test("first decision wins", () => {
  const a = applyDecision({ ...fresh }, { decision: "SETUJU", byPhone: "60111", at: new Date(1) });
  expect(a.changed).toBe(true);
  const b = applyDecision(a.quote, { decision: "TOLAK", byPhone: "60222", at: new Date(2) });
  expect(b.changed).toBe(false);
  expect(b.quote.decision).toBe("SETUJU");
  expect(b.quote.decidedBy).toBe("60111");
  expect(b.quote.decidedAt).toEqual(new Date(1));
});

test("TOLAK locks the quote", () => {
  const a = applyDecision({ ...fresh }, { decision: "TOLAK", byPhone: "60111", at: new Date(1) });
  expect(a.changed).toBe(true);
  expect(a.quote.decision).toBe("TOLAK");
  expect(a.quote.decidedBy).toBe("60111");
});

test("NAK_BERCAKAP does not lock", () => {
  const r = applyDecision({ ...fresh }, { decision: "NAK_BERCAKAP", byPhone: "60111", at: new Date(1) });
  expect(r.changed).toBe(true);
  expect(r.quote.decision).toBeNull();
  expect(r.quote.decidedBy).toBeNull();
  expect(r.quote.decidedAt).toBeNull();
  expect(r.quote.wantsCall).toBe(true);
});

test("NAK_BERCAKAP on a locked quote is ignored", () => {
  const a = applyDecision({ ...fresh }, { decision: "SETUJU", byPhone: "60111", at: new Date(1) });
  const b = applyDecision(a.quote, { decision: "NAK_BERCAKAP", byPhone: "60222", at: new Date(2) });
  expect(b.changed).toBe(false);
  expect(b.quote.decision).toBe("SETUJU");
  expect(b.quote.wantsCall).toBeFalsy();
});

test("repeated NAK_BERCAKAP is not a change (no re-alert)", () => {
  const a = applyDecision({ ...fresh }, { decision: "NAK_BERCAKAP", byPhone: "60111", at: new Date(1) });
  expect(a.changed).toBe(true);
  const b = applyDecision(a.quote, { decision: "NAK_BERCAKAP", byPhone: "60111", at: new Date(2) });
  expect(b.changed).toBe(false);
  expect(b.quote.wantsCall).toBe(true);
});
