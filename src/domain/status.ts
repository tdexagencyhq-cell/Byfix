import { QC_INCOMPLETE } from "@/domain/qc";

export type TicketStatus =
  | "DITERIMA"
  | "DIAGNOSIS"
  | "MENUNGGU_KELULUSAN"
  | "TUNGGU_PART"
  | "SEDANG_BAIKI"
  | "QC"
  | "SIAP_DIAMBIL"
  | "SELESAI"
  | "TIDAK_DAPAT_DIBAIKI"
  | "DIBATALKAN";

/** Bahasa Melayu labels for each ticket status. */
export const STATUS_LABEL: Record<TicketStatus, string> = {
  DITERIMA: "Diterima",
  DIAGNOSIS: "Diagnosis",
  MENUNGGU_KELULUSAN: "Menunggu kelulusan",
  TUNGGU_PART: "Tunggu part",
  SEDANG_BAIKI: "Sedang baiki",
  QC: "QC",
  SIAP_DIAMBIL: "Siap diambil",
  SELESAI: "Selesai",
  TIDAK_DAPAT_DIBAIKI: "Tidak dapat dibaiki",
  DIBATALKAN: "Dibatalkan",
};

/** Legal edges of the ticket status machine. Anything not listed is illegal. */
const EDGES: Record<TicketStatus, readonly TicketStatus[]> = {
  DITERIMA: ["DIAGNOSIS", "DIBATALKAN"],
  DIAGNOSIS: ["MENUNGGU_KELULUSAN", "TUNGGU_PART", "SEDANG_BAIKI", "TIDAK_DAPAT_DIBAIKI"],
  // DIAGNOSIS here = customer refused; technician decides next.
  MENUNGGU_KELULUSAN: ["DIAGNOSIS", "TUNGGU_PART", "SEDANG_BAIKI", "TIDAK_DAPAT_DIBAIKI"],
  TUNGGU_PART: ["SEDANG_BAIKI", "MENUNGGU_KELULUSAN"],
  SEDANG_BAIKI: ["QC", "MENUNGGU_KELULUSAN", "TUNGGU_PART", "TIDAK_DAPAT_DIBAIKI"],
  QC: ["SIAP_DIAMBIL", "SEDANG_BAIKI"],
  SIAP_DIAMBIL: ["SELESAI"],
  SELESAI: [],
  TIDAK_DAPAT_DIBAIKI: ["SELESAI"],
  DIBATALKAN: [],
};

export interface TransitionContext {
  beforePhotos: number;
  afterPhotos: number;
  partsEta: Date | null;
  paymentRecorded: boolean;
  pendingQuote: boolean;
  /** Post-repair test checklist done (QC -> SIAP_DIAMBIL). Never overridable. */
  qcComplete: boolean;
}

export type TransitionResult = { ok: true } | { ok: false; reason: string };

/** Statuses that can legally follow `from`. */
export function nextStatuses(from: TicketStatus): TicketStatus[] {
  return [...EDGES[from]];
}

/** Terminal statuses: no further changes are possible. */
export function isTerminal(s: TicketStatus): boolean {
  return s === "SELESAI" || s === "DIBATALKAN";
}

/**
 * Checks whether a status change is allowed.
 * Edge legality is checked first, then the target-specific guard.
 */
export function checkTransition(
  from: TicketStatus,
  to: TicketStatus,
  ctx: TransitionContext,
): TransitionResult {
  if (!EDGES[from].includes(to)) {
    return { ok: false, reason: "Perubahan status tidak dibenarkan" };
  }
  switch (to) {
    case "SEDANG_BAIKI":
      if (ctx.beforePhotos < 3) return { ok: false, reason: "Ambil 3 gambar SEBELUM dahulu" };
      if (ctx.pendingQuote) return { ok: false, reason: "Menunggu kelulusan pelanggan" };
      break;
    case "SIAP_DIAMBIL":
      if (!ctx.qcComplete) return { ok: false, reason: QC_INCOMPLETE };
      if (ctx.afterPhotos < 3) return { ok: false, reason: "Ambil 3 gambar SELEPAS dahulu" };
      break;
    case "TUNGGU_PART":
      if (ctx.partsEta === null) return { ok: false, reason: "Isi anggaran tarikh part sampai" };
      break;
    case "SELESAI":
      if (!ctx.paymentRecorded) return { ok: false, reason: "Rekod bayaran dahulu" };
      break;
    default:
      break;
  }
  return { ok: true };
}
