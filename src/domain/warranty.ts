/** Warranty end date, computed on the Asia/Kuala_Lumpur calendar (UTC+8, no DST). */
const KL_OFFSET_MS = 8 * 60 * 60 * 1000;
export const DEFAULT_WARRANTY_MONTHS = 3;

function daysInMonth(year: number, month0: number): number {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

/**
 * Payment date + `months`, clamped to the month end (31 Jan + 1 month = 28/29 Feb).
 * Returns midnight (KL) at the start of the end date.
 */
export function warrantyEndsAt(paidAt: Date, months: number): Date {
  const kl = new Date(paidAt.getTime() + KL_OFFSET_MS);
  const total = kl.getUTCFullYear() * 12 + kl.getUTCMonth() + months;
  const year = Math.floor(total / 12);
  const month0 = total % 12;
  const day = Math.min(kl.getUTCDate(), daysInMonth(year, month0));
  return new Date(Date.UTC(year, month0, day) - KL_OFFSET_MS);
}

/** Chosen quote grade, then the ticket field (the counter's agreed choice), then price item, then the default. */
export function pickWarrantyMonths(opts: {
  chosenGradeMonths?: number | null;
  priceItemMonths?: number | null;
  ticketMonths?: number | null;
}): number {
  return opts.chosenGradeMonths ?? opts.ticketMonths ?? opts.priceItemMonths ?? DEFAULT_WARRANTY_MONTHS;
}
