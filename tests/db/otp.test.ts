import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { requestOtp, verifyOtp, readCheckinProfile, FakeOtpSender, setOtpSender, getOtpSender } from "@/server/otp";
import { findOrCreateCustomer } from "@/server/customers";
import { resetDb } from "./helpers";

const p = "60123456789";
const fake = new FakeOtpSender();
const now = new Date("2026-12-08T10:00:00Z");

beforeEach(async () => {
  await resetDb();
  setOtpSender(fake);
});
afterAll(() => prisma.$disconnect());

test("code expires after 5 min", async () => {
  const t0 = new Date();
  expect((await requestOtp(p, t0)).ok).toBe(true);
  const code = fake.last(p)!;
  const r = await verifyOtp(p, code, new Date(t0.getTime() + 5 * 60e3 + 1));
  expect(r).toEqual({ ok: false, reason: "Kod telah tamat tempoh" });
});

test("correct code within 5 min gives a session token; code is single use", async () => {
  await requestOtp(p, now);
  const code = fake.last(p)!;
  expect(code).toMatch(/^\d{6}$/);
  const r = await verifyOtp(p, code, new Date(now.getTime() + 60e3));
  expect(r.ok).toBe(true);
  expect((await verifyOtp(p, code, now)).ok).toBe(false);
});

test("code is stored hashed", async () => {
  await requestOtp(p, now);
  const code = fake.last(p)!;
  const row = await prisma.otpCode.findFirstOrThrow();
  expect(row.codeHash).not.toContain(code);
  expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
});

test("4th request in 15 min refused, allowed after window", async () => {
  for (let i = 0; i < 3; i++) expect((await requestOtp(p, now)).ok).toBe(true);
  expect(await requestOtp(p, now)).toEqual({ ok: false, reason: "Terlalu banyak cubaan, cuba lagi sebentar" });
  expect((await requestOtp(p, new Date(now.getTime() + 15 * 60e3 + 1))).ok).toBe(true);
});

test("6th wrong attempt invalidates even correct code", async () => {
  await requestOtp(p, now);
  const code = fake.last(p)!;
  for (let i = 0; i < 5; i++) expect(await verifyOtp(p, "000000", now)).toEqual({ ok: false, reason: "Kod tidak sah" });
  expect((await verifyOtp(p, code, now)).ok).toBe(false);
});

test("wrong code for unknown phone is invalid", async () => {
  expect((await verifyOtp(p, "123456", now)).ok).toBe(false);
});

test("invalid phone rejected", async () => {
  expect((await requestOtp("123", now)).ok).toBe(false);
});

test("profile not readable without a valid session token", async () => {
  await findOrCreateCustomer({ phone: p, name: "Ahmad Ali", source: "FB" });
  await expect(readCheckinProfile(p, null)).rejects.toThrow();
  await expect(readCheckinProfile(p, "garbage")).rejects.toThrow();
  await requestOtp(p, new Date());
  const v = await verifyOtp(p, fake.last(p)!, new Date());
  if (!v.ok) throw new Error("expected ok");
  const prof = await readCheckinProfile(p, v.sessionToken);
  expect(prof?.name).toBe("Ahmad Ali");
  // token is bound to the phone
  await expect(readCheckinProfile("60129999999", v.sessionToken)).rejects.toThrow();
});

test("WhatsApp sender is used when WA env vars are set", () => {
  setOtpSender(null);
  const old = { t: process.env.WA_TOKEN, id: process.env.WA_PHONE_NUMBER_ID };
  process.env.WA_TOKEN = "x";
  process.env.WA_PHONE_NUMBER_ID = "123";
  try {
    expect(getOtpSender().constructor.name).toBe("WhatsAppOtpSender");
  } finally {
    setOtpSender(null);
    if (old.t === undefined) delete process.env.WA_TOKEN;
    else process.env.WA_TOKEN = old.t;
    if (old.id === undefined) delete process.env.WA_PHONE_NUMBER_ID;
    else process.env.WA_PHONE_NUMBER_ID = old.id;
  }
});

test("verified draft links to the customer without staff link step", async () => {
  // covered in checkin e2e; here: token is accepted by isVerified for the same phone only
  const { isVerified } = await import("@/server/otp");
  await requestOtp(p, new Date());
  const v = await verifyOtp(p, fake.last(p)!, new Date());
  if (!v.ok) throw new Error("x");
  expect(isVerified(p, v.sessionToken)).toBe(true);
  expect(isVerified("60129999999", v.sessionToken)).toBe(false);
});
