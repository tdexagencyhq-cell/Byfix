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

/** Start (epoch ms) of the Asia/Kuala_Lumpur calendar day containing `d`. */
export function startOfKlDay(d: Date): number {
  return endOfKlDay(d) - DAY_MS;
}

export type BoardFilter = "semua" | "saya" | "siap" | "kelulusan" | "part" | "eta" | "lewat" | "nakbercakap";

export const BOARD_FILTER_LABELS: [BoardFilter, string][] = [
  ["semua", "Semua"],
  ["saya", "Tiket saya"],
  ["siap", "Siap diambil"],
  ["kelulusan", "Tunggu kelulusan"],
  ["part", "Part lewat"],
  ["eta", "Lepas anggaran siap"],
  ["lewat", "Lewat"],
  ["nakbercakap", "Nak bercakap"],
];

export function parseBoardFilter(v: string | undefined): BoardFilter {
  return BOARD_FILTER_LABELS.some(([k]) => k === v) ? (v as BoardFilter) : "semua";
}

/** Single source of truth for which cards a board filter shows; the dashboard counts use it too. */
export function matchesBoardFilter(
  c: { status: TicketStatus; techId: string | null; flags: Flags },
  filter: BoardFilter,
  staffId: string,
): boolean {
  switch (filter) {
    case "saya": return c.techId === staffId;
    case "siap": return c.status === "SIAP_DIAMBIL";
    case "kelulusan": return c.flags.quoteStale;
    case "part": return c.flags.partsLate;
    case "eta": return c.flags.etaLate;
    case "lewat": return c.flags.late;
    case "nakbercakap": return c.flags.wantsCall;
    default: return true;
  }
}
