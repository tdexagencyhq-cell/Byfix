import { test, expect } from "vitest";
import { maskName, hashCode, signSessionToken, verifySessionToken, generateCode } from "@/domain/otp";
import { queueNumber, klDayStart } from "@/domain/checkin";

const S = "x".repeat(40);

test("mask name", () => {
  expect(maskName("Muhamad Amir Azmi")).toBe("M*** A*** A***");
  expect(maskName("Ahmad Ali")).toBe("A*** A***");
  expect(maskName("  siti  ")).toBe("S***");
});

test("code is 6 digits", () => {
  for (let i = 0; i < 50; i++) expect(generateCode()).toMatch(/^\d{6}$/);
});

test("hash depends on code, phone and secret", () => {
  const h = hashCode("123456", "60123456789", S);
  expect(h).not.toBe(hashCode("123457", "60123456789", S));
  expect(h).not.toBe(hashCode("123456", "60123456780", S));
  expect(h).not.toBe(hashCode("123456", "60123456789", "y".repeat(40)));
  expect(h).not.toContain("123456");
});

test("session token: valid, expired, tampered, other phone", () => {
  const t0 = new Date("2026-12-08T10:00:00Z");
  const tok = signSessionToken("60123456789", t0, S);
  expect(verifySessionToken(tok, "60123456789", t0, S)).toBe(true);
  expect(verifySessionToken(tok, "60123456789", new Date(t0.getTime() + 15 * 60e3 - 1), S)).toBe(true);
  expect(verifySessionToken(tok, "60123456789", new Date(t0.getTime() + 15 * 60e3 + 1), S)).toBe(false);
  expect(verifySessionToken(tok, "60123456780", t0, S)).toBe(false);
  expect(verifySessionToken(tok + "x", "60123456789", t0, S)).toBe(false);
  expect(verifySessionToken("", "60123456789", t0, S)).toBe(false);
  expect(verifySessionToken(tok, "60123456789", t0, "z".repeat(40))).toBe(false);
});

test("queue number pads and uses Kuala Lumpur day", () => {
  expect(queueNumber(0)).toBe("A001");
  expect(queueNumber(41)).toBe("A042");
  expect(queueNumber(999)).toBe("A1000");
  // 2026-12-08 17:00Z is already 09 Dec 01:00 in KL
  expect(klDayStart(new Date("2026-12-08T17:00:00Z")).toISOString()).toBe("2026-12-08T16:00:00.000Z");
  expect(klDayStart(new Date("2026-12-08T15:59:00Z")).toISOString()).toBe("2026-12-07T16:00:00.000Z");
});
