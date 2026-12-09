/** Acknowledge-only warnings and the whitelist of guards that a manager may override. */

export type WarningCode = "PERNAH_KOMPLEN" | "CLAIM_BERULANG" | "KESAN_AIR" | "IMEI_PEMILIK_LAIN" | "TIKET_AKTIF";
export type Warning = { code: WarningCode; message: string };

export const WARNING_CODES: readonly WarningCode[] = ["PERNAH_KOMPLEN", "CLAIM_BERULANG", "KESAN_AIR", "IMEI_PEMILIK_LAIN", "TIKET_AKTIF"];

export const COMPLAINT_TAG = "Pernah komplen";

export interface WarningContext {
  customerTags: string[];
  claimCountOnDevice: number;
  wasWet: boolean | null;
  /** Already masked (maskPhone). */
  imeiOtherOwnerPhones: string[];
  activeTicketNumbers: string[];
}

export function warningsFor(ctx: WarningContext): Warning[] {
  const out: Warning[] = [];
  if (ctx.customerTags.includes(COMPLAINT_TAG)) {
    out.push({ code: "PERNAH_KOMPLEN", message: `Pelanggan bertag "Pernah komplen" — terangkan harga & terma dengan jelas` });
  }
  if (ctx.claimCountOnDevice > 0) {
    out.push({ code: "CLAIM_BERULANG", message: `Peranti ini sudah ${ctx.claimCountOnDevice} kali claim` });
  }
  if (ctx.wasWet === true) {
    out.push({ code: "KESAN_AIR", message: "Pelanggan kata fon pernah masuk air — risiko kerosakan tersembunyi" });
  }
  if (ctx.imeiOtherOwnerPhones.length > 0) {
    out.push({ code: "IMEI_PEMILIK_LAIN", message: `IMEI ini pernah didaftar oleh ${ctx.imeiOtherOwnerPhones.join(", ")} — sahkan pemilikan` });
  }
  if (ctx.activeTicketNumbers.length > 0) {
    out.push({ code: "TIKET_AKTIF", message: `Pelanggan ada tiket aktif: ${ctx.activeTicketNumbers.join(", ")}` });
  }
  return out;
}

/** Hard guards a manager/owner may relax (photos only). */
export const OVERRIDABLE_GUARDS = ["BEFORE_PHOTOS", "AFTER_PHOTOS"] as const;
export type OverridableGuard = (typeof OVERRIDABLE_GUARDS)[number];
/** Never overridable: parts ETA, payment, device password, pending quote. */
export const LOCKED_GUARDS = ["TUNGGU_PART", "PAYMENT", "PASSWORD", "PENDING_QUOTE"] as const;

export function isOverridableGuard(g: string): g is OverridableGuard {
  return (OVERRIDABLE_GUARDS as readonly string[]).includes(g);
}

export const GUARD_LABEL: Record<OverridableGuard, string> = {
  BEFORE_PHOTOS: "gambar SEBELUM",
  AFTER_PHOTOS: "gambar SELEPAS",
};

export const OVERRIDE_MIN_REASON = 10;
export const OVERRIDE_TTL_MS = 10 * 60_000;
