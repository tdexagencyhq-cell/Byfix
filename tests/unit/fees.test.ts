import { test, expect } from "vitest";
import { diagnosisFeeSen, finalChargeSen } from "@/domain/fees";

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
