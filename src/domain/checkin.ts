/** Check-in form rules shared by the public page and server actions. Pure. */
import { normalizePhone } from "@/domain/phone";
import { parsePriceSen } from "@/domain/price";

export const SOURCES = [
  { value: "KENALAN", label: "Kenalan" },
  { value: "FB", label: "FB" },
  { value: "IG", label: "IG" },
  { value: "TT", label: "TT" },
  { value: "WEBSITE", label: "Website" },
  { value: "FLYERS", label: "Flyers" },
  { value: "LAIN_LAIN", label: "Lain-lain" },
] as const;
export type SourceValue = (typeof SOURCES)[number]["value"];

export const PROBLEMS = [
  "Skrin pecah", "Bateri", "Tak boleh cas", "Masuk air", "Tak menyala",
  "Kamera", "Speaker/Mic", "Butang", "Lain-lain",
] as const;

export const CHECKLIST_ITEMS = [
  "Skrin", "Butang", "Kamera depan", "Kamera belakang", "Face ID/Cap jari",
  "Speaker", "Mic", "Port cas", "Badan/rangka",
] as const;

export const DEPOSIT_METHODS = ["Tunai", "Kad", "QR", "Transfer"] as const;
export const WARRANTY_OPTIONS = [1, 3, 6] as const;

/** "A001"…; the number is the daily draft count + 1. */
export function queueNumber(countToday: number): string {
  return `A${String(countToday + 1).padStart(3, "0")}`;
}

/** Start (UTC instant) of the Asia/Kuala_Lumpur calendar day containing `now` (KL is UTC+8, no DST). */
export function klDayStart(now: Date): Date {
  const KL = 8 * 3600_000;
  const local = new Date(now.getTime() + KL);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - KL);
}

export interface RawDraftForm {
  phone: string;
  name: string;
  email?: string;
  address?: string;
  source?: string;
  sourceOther?: string;
  brand: string;
  model: string;
  problems: string[];
  howDamaged?: string;
  wasWet: string; // YA | TIDAK | TAK_PASTI
  altPhone?: string;
  altRelation?: string;
  autoApproveRm?: string;
  passwordMode: string; // CORAK | PIN | TIDAK_BERI
  consentService: boolean;
  consentMarketing: boolean;
  termsAccepted: boolean;
  hasSignature: boolean;
}

export interface ParsedDraft {
  phone: string;
  name: string;
  email?: string;
  address?: string;
  source?: SourceValue;
  sourceOther?: string;
  brand: string;
  model: string;
  problems: string[];
  howDamaged?: string;
  wasWet: boolean | null;
  altPhone?: string;
  altRelation?: string;
  autoApproveLimitSen?: number;
  passwordMode: "CORAK" | "PIN" | "TIDAK_BERI";
}

type Result = { ok: true; value: ParsedDraft } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const t = (s: string | undefined) => (s ?? "").trim();

export function parseDraftForm(f: RawDraftForm, ctx: { customerExists: boolean }): Result {
  const phone = normalizePhone(t(f.phone));
  if (!phone) return fail("Nombor telefon tidak sah");
  const name = t(f.name);
  if (!name) return fail("Sila isi nama");
  if (!t(f.brand) || !t(f.model)) return fail("Sila pilih jenama dan model");
  if (!f.problems?.length) return fail("Sila pilih sekurang-kurangnya satu masalah");
  if (!["YA", "TIDAK", "TAK_PASTI"].includes(f.wasWet)) return fail("Sila jawab soalan air");
  if (!["CORAK", "PIN", "TIDAK_BERI"].includes(f.passwordMode)) return fail("Sila pilih pilihan password");

  let source: SourceValue | undefined;
  if (f.source) {
    const s = SOURCES.find((x) => x.value === f.source);
    if (!s) return fail("Sumber tidak sah");
    source = s.value;
  }
  if (!source && !ctx.customerExists) return fail("Sila pilih bagaimana anda mengetahui kami");
  if (source === "LAIN_LAIN" && !ctx.customerExists && !t(f.sourceOther)) return fail("Sila nyatakan sumber (Lain-lain)");

  let altPhone: string | undefined;
  if (t(f.altPhone)) {
    const a = normalizePhone(t(f.altPhone));
    if (!a) return fail("Nombor alternatif tidak sah");
    altPhone = a;
  }
  let autoApproveLimitSen: number | undefined;
  if (t(f.autoApproveRm)) {
    const sen = parsePriceSen(t(f.autoApproveRm));
    if (sen == null) return fail("Had kerja tambahan tidak sah");
    autoApproveLimitSen = sen;
  }
  if (!f.consentService) return fail("Sila bersetuju data anda diproses untuk servis ini");
  if (!f.termsAccepted) return fail("Sila setuju dengan terma servis");
  if (!f.hasSignature) return fail("Sila tandatangan");

  return {
    ok: true,
    value: {
      phone,
      name,
      email: t(f.email) || undefined,
      address: t(f.address) || undefined,
      source,
      sourceOther: source === "LAIN_LAIN" ? t(f.sourceOther) || undefined : undefined,
      brand: t(f.brand),
      model: t(f.model),
      problems: f.problems,
      howDamaged: t(f.howDamaged) || undefined,
      wasWet: f.wasWet === "YA" ? true : f.wasWet === "TIDAK" ? false : null,
      altPhone,
      altRelation: t(f.altRelation) || undefined,
      autoApproveLimitSen,
      passwordMode: f.passwordMode as ParsedDraft["passwordMode"],
    },
  };
}
