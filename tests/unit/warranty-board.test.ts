import { test, expect } from "vitest";
import { warrantyEndsAt, pickWarrantyMonths } from "@/domain/warranty";
import { ticketFlags } from "@/domain/board";

const kl = (s: string) => new Date(`${s}+08:00`);

test("warranty clamps to month end in KL calendar", () => {
  expect(warrantyEndsAt(kl("2027-01-31T10:00:00"), 1)).toEqual(kl("2027-02-28T00:00:00"));
  expect(warrantyEndsAt(kl("2028-01-31T10:00:00"), 1)).toEqual(kl("2028-02-29T00:00:00"));
  expect(warrantyEndsAt(kl("2026-08-31T10:00:00"), 6)).toEqual(kl("2027-02-28T00:00:00"));
  expect(warrantyEndsAt(kl("2026-12-08T10:00:00"), 3)).toEqual(kl("2027-03-08T00:00:00"));
});

test("late-night KL payment uses the KL date, not UTC", () => {
  // 2027-01-31 23:30 KL is 15:30 UTC the same day; 2027-02-01 00:30 KL is 16:30 UTC on 31 Jan.
  expect(warrantyEndsAt(kl("2027-02-01T00:30:00"), 1)).toEqual(kl("2027-03-01T00:00:00"));
});

test("warranty source precedence", () => {
  expect(pickWarrantyMonths({ chosenGradeMonths: 1, priceItemMonths: 6, ticketMonths: 3 })).toBe(1);
  expect(pickWarrantyMonths({ priceItemMonths: 6, ticketMonths: 3 })).toBe(3);
  expect(pickWarrantyMonths({ priceItemMonths: 6 })).toBe(6);
  expect(pickWarrantyMonths({ ticketMonths: 1, priceItemMonths: 6 })).toBe(1);
  expect(pickWarrantyMonths({})).toBe(3);
});

test("board flags", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const base = { status: "DIAGNOSIS", etaDone: new Date("2026-12-12T00:00:00Z"), partsEta: null, oldestOpenQuoteAt: null, wantsCall: false } as const;
  expect(ticketFlags(base, now).late).toBe(false);
  expect(ticketFlags({ ...base, etaDone: new Date("2026-12-09T00:00:00Z") }, now).etaLate).toBe(true);
  expect(ticketFlags({ ...base, status: "SIAP_DIAMBIL", etaDone: new Date("2026-12-09T00:00:00Z") }, now).etaLate).toBe(false);
  expect(ticketFlags({ ...base, status: "TUNGGU_PART", partsEta: new Date("2026-12-09T00:00:00Z") }, now).partsLate).toBe(true);
  expect(ticketFlags({ ...base, oldestOpenQuoteAt: new Date("2026-12-09T12:00:00Z") }, now).quoteStale).toBe(true);
  expect(ticketFlags({ ...base, oldestOpenQuoteAt: new Date("2026-12-10T00:00:00Z") }, now).quoteStale).toBe(false);
  // parts ETA stored at 00:00 KL is only late once its KL day has ended
  const eta = new Date("2026-12-10T00:00:00+08:00");
  const parts = { ...base, status: "TUNGGU_PART", partsEta: eta } as const;
  expect(ticketFlags(parts, new Date("2026-12-10T23:00:00+08:00")).partsLate).toBe(false);
  expect(ticketFlags(parts, new Date("2026-12-11T00:00:00+08:00")).partsLate).toBe(true);
  const w = ticketFlags({ ...base, wantsCall: true }, now);
  expect(w.wantsCall).toBe(true);
  expect(w.late).toBe(false);
});
