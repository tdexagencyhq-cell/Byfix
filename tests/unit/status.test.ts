import { test, expect } from "vitest";
import { checkTransition, isTerminal, nextStatuses, STATUS_LABEL } from "@/domain/status";

const ctx = { beforePhotos: 3, afterPhotos: 0, partsEta: null, paymentRecorded: false, pendingQuote: false, qcComplete: true };

test("cannot skip to SIAP without after photos", () =>
  expect(checkTransition("QC", "SIAP_DIAMBIL", { ...ctx, afterPhotos: 2 })).toEqual({
    ok: false,
    reason: "Ambil 3 gambar SELEPAS dahulu",
  }));

test("SIAP ok with 3 after photos", () =>
  expect(checkTransition("QC", "SIAP_DIAMBIL", { ...ctx, afterPhotos: 3 }).ok).toBe(true));

test("SIAP needs the post-repair checklist even with 3 after photos", () =>
  expect(checkTransition("QC", "SIAP_DIAMBIL", { ...ctx, afterPhotos: 3, qcComplete: false })).toEqual({
    ok: false,
    reason: "Lengkapkan semakan selepas repair",
  }));

test("SEDANG_BAIKI needs before photos", () =>
  expect(checkTransition("DIAGNOSIS", "SEDANG_BAIKI", { ...ctx, beforePhotos: 2 })).toEqual({
    ok: false,
    reason: "Ambil 3 gambar SEBELUM dahulu",
  }));

test("TUNGGU_PART needs ETA", () =>
  expect(checkTransition("DIAGNOSIS", "TUNGGU_PART", ctx)).toEqual({
    ok: false,
    reason: "Isi anggaran tarikh part sampai",
  }));

test("SEDANG_BAIKI blocked while quote pending", () =>
  expect(checkTransition("MENUNGGU_KELULUSAN", "SEDANG_BAIKI", { ...ctx, pendingQuote: true })).toEqual({
    ok: false,
    reason: "Menunggu kelulusan pelanggan",
  }));

test("SELESAI needs payment recorded", () =>
  expect(checkTransition("SIAP_DIAMBIL", "SELESAI", ctx)).toEqual({
    ok: false,
    reason: "Rekod bayaran dahulu",
  }));

test("illegal edge", () =>
  expect(checkTransition("DITERIMA", "SELESAI", ctx)).toEqual({
    ok: false,
    reason: "Perubahan status tidak dibenarkan",
  }));

test("terminal is final", () =>
  expect(checkTransition("SELESAI", "DIAGNOSIS", ctx).ok).toBe(false));

test("edge legality is checked before target guard", () =>
  expect(checkTransition("DITERIMA", "SIAP_DIAMBIL", { ...ctx, afterPhotos: 0 })).toEqual({
    ok: false,
    reason: "Perubahan status tidak dibenarkan",
  }));

test("allowed edges with no guard pass", () => {
  expect(checkTransition("DITERIMA", "DIAGNOSIS", ctx).ok).toBe(true);
  expect(checkTransition("DIAGNOSIS", "MENUNGGU_KELULUSAN", ctx).ok).toBe(true);
  expect(checkTransition("DIAGNOSIS", "TIDAK_DAPAT_DIBAIKI", ctx).ok).toBe(true);
  expect(checkTransition("MENUNGGU_KELULUSAN", "DIAGNOSIS", ctx).ok).toBe(true);
  expect(checkTransition("QC", "SEDANG_BAIKI", ctx).ok).toBe(true);
  expect(checkTransition("TIDAK_DAPAT_DIBAIKI", "SELESAI", { ...ctx, paymentRecorded: true }).ok).toBe(true);
});

test("TUNGGU_PART passes with ETA set", () =>
  expect(checkTransition("DIAGNOSIS", "TUNGGU_PART", { ...ctx, partsEta: new Date("2026-12-20") }).ok).toBe(true));

test("SELESAI passes with payment recorded", () =>
  expect(checkTransition("SIAP_DIAMBIL", "SELESAI", { ...ctx, paymentRecorded: true }).ok).toBe(true));

test("SEDANG_BAIKI passes with 3 before photos and no pending quote", () =>
  expect(checkTransition("MENUNGGU_KELULUSAN", "SEDANG_BAIKI", ctx).ok).toBe(true));

test("isTerminal only for SELESAI and DIBATALKAN", () => {
  expect(isTerminal("SELESAI")).toBe(true);
  expect(isTerminal("DIBATALKAN")).toBe(true);
  expect(isTerminal("TIDAK_DAPAT_DIBAIKI")).toBe(false);
  expect(isTerminal("QC")).toBe(false);
});

test("nextStatuses lists legal targets", () => {
  expect([...nextStatuses("QC")].sort()).toEqual(["SEDANG_BAIKI", "SIAP_DIAMBIL"]);
  expect(nextStatuses("SELESAI")).toEqual([]);
  expect(nextStatuses("DIBATALKAN")).toEqual([]);
});

test("labels are Bahasa Melayu", () => {
  expect(STATUS_LABEL.TUNGGU_PART).toBe("Tunggu part");
  expect(STATUS_LABEL.MENUNGGU_KELULUSAN).toBe("Menunggu kelulusan");
  expect(STATUS_LABEL.TIDAK_DAPAT_DIBAIKI).toBe("Tidak dapat dibaiki");
});
