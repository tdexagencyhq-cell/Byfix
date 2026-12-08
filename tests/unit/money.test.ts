import { test, expect } from "vitest";
import { formatRM } from "@/domain/money";

test("formats sen as RM with two decimals", () => {
  expect(formatRM(25000)).toBe("RM 250.00");
  expect(formatRM(5)).toBe("RM 0.05");
  expect(formatRM(0)).toBe("RM 0.00");
});

test("formats negative amounts with sign before RM", () => {
  expect(formatRM(-3000)).toBe("-RM 30.00");
});
