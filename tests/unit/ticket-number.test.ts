import { test, expect } from "vitest";
import { nextTicketNumber } from "@/domain/ticket-number";

test("ticket number", () => {
  const d = new Date("2026-12-07T10:00:00+08:00");
  expect(nextTicketNumber(d, null)).toBe("R-2612-0001");
  expect(nextTicketNumber(d, "R-2612-0041")).toBe("R-2612-0042");
  expect(nextTicketNumber(new Date("2027-01-01T00:05:00+08:00"), "R-2612-0042")).toBe("R-2701-0001");
});

test("year-month uses Asia/Kuala_Lumpur, not UTC", () => {
  // 2026-12-31 20:30 UTC is already 2027-01-01 04:30 in KL
  expect(nextTicketNumber(new Date("2026-12-31T20:30:00Z"), null)).toBe("R-2701-0001");
});

test("sequence continues past 9999", () => {
  const d = new Date("2026-12-07T10:00:00+08:00");
  expect(nextTicketNumber(d, "R-2612-9999")).toBe("R-2612-10000");
  expect(nextTicketNumber(d, "R-2612-10000")).toBe("R-2612-10001");
});

test("malformed last number with this month's prefix throws", () => {
  const d = new Date("2026-12-07T10:00:00+08:00");
  expect(() => nextTicketNumber(d, "R-2612-abc")).toThrow();
});

test("yymm helper uses KL calendar", async () => {
  const { yymm } = await import("@/domain/ticket-number");
  expect(yymm(new Date("2026-12-31T20:30:00Z"))).toBe("2701");
});
