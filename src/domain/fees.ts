/** Diagnosis fee in sen: RM20 for a new customer, RM10 for a returning one. */
export function diagnosisFeeSen(isReturning: boolean): number {
  return isReturning ? 1000 : 2000;
}

export interface FinalChargeInput {
  agreedSen: number | null;
  approvedExtrasSen: number;
  repairProceeded: boolean;
  isReturning: boolean;
  depositSen: number;
}

export interface FinalCharge {
  totalSen: number;
  diagnosisFeeSen: number;
  balanceSen: number;
}

/**
 * Final amounts for a ticket.
 * - Repair proceeded: diagnosis fee is waived; total = agreed quote + approved extras.
 * - Repair refused: total is the diagnosis fee only.
 * balance = total - deposit (negative means a refund is due).
 */
export function finalChargeSen(t: FinalChargeInput): FinalCharge {
  const fee = t.repairProceeded ? 0 : diagnosisFeeSen(t.isReturning);
  const total = t.repairProceeded
    ? (t.agreedSen ?? 0) + t.approvedExtrasSen
    : fee;
  return {
    totalSen: total,
    diagnosisFeeSen: fee,
    balanceSen: total - t.depositSen,
  };
}
