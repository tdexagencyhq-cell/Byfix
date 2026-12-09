import { test, expect } from "vitest";
import { needsReminder, shouldNotify, recipients } from "@/domain/notify-policy";

test("reminder after 24h once", () => {
  const sentAt = new Date("2026-12-07T10:00:00+08:00");
  expect(needsReminder({ sentAt, decision: null, remindedAt: null }, new Date("2026-12-08T09:59:00+08:00"))).toBe(false);
  expect(needsReminder({ sentAt, decision: null, remindedAt: null }, new Date("2026-12-08T10:00:00+08:00"))).toBe(true);
  expect(needsReminder({ sentAt, decision: null, remindedAt: new Date() }, new Date("2026-12-09T10:00:00+08:00"))).toBe(false);
});

test("no reminder once decided", () => {
  const sentAt = new Date("2026-12-07T10:00:00+08:00");
  expect(needsReminder({ sentAt, decision: "SETUJU", remindedAt: null }, new Date("2026-12-09T10:00:00+08:00"))).toBe(false);
  expect(needsReminder({ sentAt, decision: "TOLAK", remindedAt: null }, new Date("2026-12-09T10:00:00+08:00"))).toBe(false);
});

test("quiet statuses", () => {
  expect(shouldNotify({ kind: "STATUS", to: "DIAGNOSIS" })).toBe(false);
  expect(shouldNotify({ kind: "STATUS", to: "SEDANG_BAIKI" })).toBe(false);
  expect(shouldNotify({ kind: "STATUS", to: "SIAP_DIAMBIL" })).toBe(true);
});

test("notify statuses", () => {
  for (const to of ["DITERIMA", "MENUNGGU_KELULUSAN", "TUNGGU_PART", "SIAP_DIAMBIL", "SELESAI", "TIDAK_DAPAT_DIBAIKI"] as const) {
    expect(shouldNotify({ kind: "STATUS", to })).toBe(true);
  }
});

test("parts late and quote events notify", () => {
  expect(shouldNotify({ kind: "PARTS_LATE" })).toBe(true);
  expect(shouldNotify({ kind: "QUOTE_SENT" })).toBe(true);
  expect(shouldNotify({ kind: "QUOTE_REMINDER" })).toBe(true);
  expect(shouldNotify({ kind: "QUOTE_AUTO_APPROVED", quoteId: "q1" })).toBe(true);
});

test("recipients dedupe", () => {
  expect(recipients({ primaryPhone: "60111", altPhone: "60111" })).toEqual(["60111"]);
});

test("recipients include alternate", () => {
  expect(recipients({ primaryPhone: "60111", altPhone: "60222" })).toEqual(["60111", "60222"]);
  expect(recipients({ primaryPhone: "60111", altPhone: null })).toEqual(["60111"]);
});
