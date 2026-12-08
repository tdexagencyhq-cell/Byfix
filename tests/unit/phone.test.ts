import { test, expect } from "vitest";
import { normalizePhone, formatPhone } from "@/domain/phone";

test.each(["012-345 6789", "+60 12-3456789", "60123456789", " 0123456789 ", "012 3456789"])(
  "normalizes %s",
  (s) => expect(normalizePhone(s)).toBe("60123456789"),
);

test("normalizes 11-digit mobile", () => {
  expect(normalizePhone("011-1234 5678")).toBe("601112345678");
});

test("rejects junk", () => {
  expect(normalizePhone("12345")).toBeNull();
  expect(normalizePhone("abc")).toBeNull();
});

test("formats normalized 10-digit number", () => {
  expect(formatPhone("60123456789")).toBe("012-345 6789");
});

test("formats normalized 11-digit mobile", () => {
  expect(formatPhone("601112345678")).toBe("011-1234 5678");
});

test("rejects subscriber starting with 0 after prefix stripping", () => {
  expect(normalizePhone("00123456789")).toBeNull();
});

import { maskPhone } from "@/domain/phone";
test("maskPhone hides the middle digits", () => {
  expect(maskPhone("60123456789")).toBe("012-*** 6789");
  expect(maskPhone("junk")).toBe("***");
});
