const KL_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kuala_Lumpur",
  year: "2-digit",
  month: "2-digit",
});

/**
 * Next ticket number in the form R-YYMM-NNNN, using the Asia/Kuala_Lumpur calendar month.
 * `lastForMonth` is the most recent ticket number issued; the sequence resets when the month changes
 * (i.e. when `lastForMonth` does not carry this month's prefix).
 */
export function nextTicketNumber(now: Date, lastForMonth: string | null): string {
  const parts = KL_PARTS.formatToParts(now);
  const yy = parts.find((p) => p.type === "year")!.value;
  const mm = parts.find((p) => p.type === "month")!.value;
  const prefix = `R-${yy}${mm}-`;

  let seq = 1;
  if (lastForMonth !== null && lastForMonth.startsWith(prefix)) {
    const m = /^R-\d{4}-(\d{4,})$/.exec(lastForMonth);
    if (!m) throw new Error(`Nombor tiket tidak sah: ${lastForMonth}`);
    seq = parseInt(m[1], 10) + 1;
  }
  return `${prefix}${String(seq).padStart(4, "0")}`;
}
