import { test, expect } from "vitest";
import { isShopOpen, DEFAULT_HOURS } from "@/domain/business-hours";

const H = { open: "10:00", close: "21:00" };

test("Friday closed", () => {
  expect(isShopOpen(new Date("2026-12-11T12:00:00+08:00"), H)).toBe(false);
});

test("Saturday 12:00 open", () => {
  expect(isShopOpen(new Date("2026-12-12T12:00:00+08:00"), H)).toBe(true);
});

test("Saturday 09:59 closed", () => {
  expect(isShopOpen(new Date("2026-12-12T09:59:00+08:00"), H)).toBe(false);
});

test("Saturday 10:00 open (inclusive open)", () => {
  expect(isShopOpen(new Date("2026-12-12T10:00:00+08:00"), H)).toBe(true);
});

test("Saturday 21:00 closed (exclusive close)", () => {
  expect(isShopOpen(new Date("2026-12-12T21:00:00+08:00"), H)).toBe(false);
});

test("UTC boundary: Friday 00:30 KL is closed even though UTC is Thursday", () => {
  // 2026-12-10T16:30Z = 2026-12-11 00:30 in Asia/Kuala_Lumpur (Friday)
  expect(isShopOpen(new Date("2026-12-10T16:30:00Z"), H)).toBe(false);
});

test("UTC boundary: Thursday 23:30 KL is open time-wise on Thursday", () => {
  // 2026-12-10T15:30Z = 2026-12-10 23:30 KL (Thursday), after close -> closed
  expect(isShopOpen(new Date("2026-12-10T15:30:00Z"), H)).toBe(false);
  // 2026-12-10T04:00Z = 2026-12-10 12:00 KL (Thursday) -> open
  expect(isShopOpen(new Date("2026-12-10T04:00:00Z"), H)).toBe(true);
});

test("default hours are 10:00-21:00", () => {
  expect(DEFAULT_HOURS).toEqual({ open: "10:00", close: "21:00" });
});
