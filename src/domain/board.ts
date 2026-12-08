import type { TicketStatus } from "@/domain/status";

export const BOARD_COLUMNS: readonly TicketStatus[] = [
  "DITERIMA",
  "DIAGNOSIS",
  "MENUNGGU_KELULUSAN",
  "TUNGGU_PART",
  "SEDANG_BAIKI",
  "QC",
  "SIAP_DIAMBIL",
];

const DAY_MS = 24 * 60 * 60 * 1000;
const KL_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Epoch ms of the end of the Asia/Kuala_Lumpur calendar day containing `d`. */
export function endOfKlDay(d: Date): number {
  const klDayStart = Math.floor((d.getTime() + KL_OFFSET_MS) / DAY_MS) * DAY_MS;
  return klDayStart + DAY_MS - KL_OFFSET_MS;
}

export interface FlagInput {
  status: TicketStatus;
  etaDone: Date;
  partsEta: Date | null;
  /** Oldest unanswered (undecided, customer-needed) quote sent time. */
  oldestOpenQuoteAt: Date | null;
  wantsCall: boolean;
}

export interface Flags {
  etaLate: boolean;
  partsLate: boolean;
  quoteStale: boolean;
  wantsCall: boolean;
  /** Lewat = any of the three overdue flags. */
  late: boolean;
}

/** Red flags on a board card. ETA siap is only overdue until the device is ready. */
export function ticketFlags(t: FlagInput, now: Date): Flags {
  const beforeReady = BOARD_COLUMNS.indexOf(t.status) < BOARD_COLUMNS.indexOf("SIAP_DIAMBIL");
  const etaLate = beforeReady && t.etaDone.getTime() < now.getTime();
  const partsLate = t.status === "TUNGGU_PART" && t.partsEta !== null && now.getTime() >= endOfKlDay(t.partsEta);
  const quoteStale = t.oldestOpenQuoteAt !== null && now.getTime() - t.oldestOpenQuoteAt.getTime() >= DAY_MS;
  return { etaLate, partsLate, quoteStale, wantsCall: t.wantsCall, late: etaLate || partsLate || quoteStale };
}
