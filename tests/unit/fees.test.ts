import { test, expect } from "vitest";
import { diagnosisFeeSen, finalChargeSen, paymentSummary } from "@/domain/fees";

test("fee new vs returning", () => {
  expect(diagnosisFeeSen(false)).toBe(2000);
  expect(diagnosisFeeSen(true)).toBe(1000);
});

test("fee waived when repair proceeds", () =>
  expect(
    finalChargeSen({ agreedSen: 25000, approvedExtrasSen: 8000, repairProceeded: true, isReturning: false, depositSen: 5000 }),
  ).toEqual({ totalSen: 33000, diagnosisFeeSen: 0, balanceSen: 28000 }));

test("only diagnosis fee when refused", () =>
  expect(
    finalChargeSen({ agreedSen: null, approvedExtrasSen: 0, repairProceeded: false, isReturning: true, depositSen: 0 }),
  ).toEqual({ totalSen: 1000, diagnosisFeeSen: 1000, balanceSen: 1000 }));

test("deposit larger than diagnosis fee gives negative balance (refund due)", () =>
  expect(
    finalChargeSen({ agreedSen: 25000, approvedExtrasSen: 0, repairProceeded: false, isReturning: false, depositSen: 5000 }).balanceSen,
  ).toBe(-3000));

const base = { agreedSen: 25000, approvedExtrasSen: 8000, isReturning: false, depositSen: 5000 };

test("status page summary: repair in progress shows the balance due", () =>
  expect(paymentSummary({ ...base, repairProceeded: true, noRepair: false, paymentSen: null })).toEqual({
    agreedSen: 25000, extrasSen: 8000, diagnosisFeeSen: null, depositSen: 5000, paidSen: null, balanceSen: 28000,
  }));

test("status page summary: after payment shows what was paid and zero balance", () =>
  expect(paymentSummary({ ...base, repairProceeded: true, noRepair: false, paymentSen: 28000 })).toEqual({
    agreedSen: 25000, extrasSen: 8000, diagnosisFeeSen: null, depositSen: 5000, paidSen: 33000, balanceSen: 0,
  }));

test("status page summary: not repairable charges the diagnosis fee only, never the agreed price", () => {
  expect(paymentSummary({ ...base, depositSen: 0, repairProceeded: false, noRepair: true, paymentSen: null })).toEqual({
    agreedSen: null, extrasSen: 0, diagnosisFeeSen: 2000, depositSen: 0, paidSen: null, balanceSen: 2000,
  });
  expect(paymentSummary({ ...base, depositSen: 0, repairProceeded: false, noRepair: true, paymentSen: 2000 })).toMatchObject({
    diagnosisFeeSen: 2000, paidSen: 2000, balanceSen: 0,
  });
});

test("status page summary: before diagnosis no balance is shown", () =>
  expect(paymentSummary({ ...base, repairProceeded: false, noRepair: false, paymentSen: null }).balanceSen).toBeNull());
