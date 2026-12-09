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

export interface PaymentSummaryInput {
  agreedSen: number | null;
  approvedExtrasSen: number;
  /** Repair went ahead (in repair now, or closed after Siap diambil). */
  repairProceeded: boolean;
  /** Closed or closing without repair: TIDAK_DAPAT_DIBAIKI, or SELESAI that never passed Siap diambil. */
  noRepair: boolean;
  isReturning: boolean;
  depositSen: number;
  /** Final payment recorded at collection (null until paid). */
  paymentSen: number | null;
}

export interface PaymentSummary {
  /** Null when the customer is not charged the repair price (no repair). */
  agreedSen: number | null;
  extrasSen: number;
  /** Set only when the diagnosis fee is what is charged. */
  diagnosisFeeSen: number | null;
  depositSen: number;
  /** Deposit + final payment, once paid. */
  paidSen: number | null;
  /** Amount still due; 0 once paid; null while the amount is not yet known. */
  balanceSen: number | null;
}

/** What the customer-facing status page shows under "Bayaran". Pure. */
export function paymentSummary(i: PaymentSummaryInput): PaymentSummary {
  const charge = finalChargeSen({
    agreedSen: i.agreedSen,
    approvedExtrasSen: i.approvedExtrasSen,
    repairProceeded: i.repairProceeded,
    isReturning: i.isReturning,
    depositSen: i.depositSen,
  });
  const paidSen = i.paymentSen === null ? null : i.paymentSen + i.depositSen;
  const balanceSen = paidSen !== null ? 0 : i.repairProceeded || i.noRepair ? charge.balanceSen : null;
  return {
    agreedSen: i.noRepair ? null : i.agreedSen,
    extrasSen: i.noRepair ? 0 : i.approvedExtrasSen,
    diagnosisFeeSen: i.noRepair ? charge.diagnosisFeeSen : null,
    depositSen: i.depositSen,
    paidSen,
    balanceSen,
  };
}
