import { test, expect } from "vitest";
import { warningsFor, isOverridableGuard } from "@/domain/warnings";

const base = { customerTags: [], claimCountOnDevice: 0, wasWet: null, imeiOtherOwnerPhones: [], activeTicketNumbers: [] };

test("imei other owner warns", () => {
  const w = warningsFor({ ...base, imeiOtherOwnerPhones: ["019-*** 8888"] });
  expect(w[0].code).toBe("IMEI_PEMILIK_LAIN");
  expect(w[0].message).toBe("IMEI ini pernah didaftar oleh 019-*** 8888 — sahkan pemilikan");
});
test("no warnings for clean customer", () => expect(warningsFor(base)).toEqual([]));
test("all warnings with exact copy", () => {
  const w = warningsFor({ customerTags: ["Pernah komplen"], claimCountOnDevice: 2, wasWet: true, imeiOtherOwnerPhones: [], activeTicketNumbers: ["R-2612-0001", "R-2612-0002"] });
  expect(w.map((x) => x.code)).toEqual(["PERNAH_KOMPLEN", "CLAIM_BERULANG", "KESAN_AIR", "TIKET_AKTIF"]);
  expect(w[0].message).toBe('Pelanggan bertag "Pernah komplen" — terangkan harga & terma dengan jelas');
  expect(w[1].message).toBe("Peranti ini sudah 2 kali claim");
  expect(w[3].message).toBe("Pelanggan ada tiket aktif: R-2612-0001, R-2612-0002");
});
test("wasWet false/null does not warn", () => {
  expect(warningsFor({ ...base, wasWet: false })).toEqual([]);
});
test("only photo guards are overridable", () => {
  expect(isOverridableGuard("BEFORE_PHOTOS")).toBe(true);
  expect(isOverridableGuard("AFTER_PHOTOS")).toBe(true);
  for (const g of ["TUNGGU_PART", "PAYMENT", "PASSWORD", "PENDING_QUOTE", "x"]) expect(isOverridableGuard(g)).toBe(false);
});
