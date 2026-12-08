"use server";
import { prisma } from "@/server/db";
import { normalizePhone } from "@/domain/phone";
import { maskName } from "@/domain/otp";
import { requestOtp, verifyOtp, readCheckinProfile, type CheckinProfile } from "@/server/otp";
import { submitDraft, type SubmitDraftInput } from "@/server/checkin";
import { listModels } from "@/server/price-list";
import { allowGlobal, BUSY_MESSAGE } from "@/server/public-limiter";
import type { DeviceSecret } from "@/domain/password-vault";

const TEN_MIN = 10 * 60_000;
type Err = { ok: false; error: string };

/** Only the masked name is returned for a known phone: no personal data before OTP verification. */
export async function lookupPhoneAction(
  phone: string,
): Promise<Err | { ok: true; phone: string; known: false } | { ok: true; phone: string; known: true; masked: string }> {
  if (!allowGlobal("phone", 60, TEN_MIN)) return { ok: false, error: BUSY_MESSAGE };
  const n = normalizePhone(phone);
  if (!n) return { ok: false, error: "Nombor telefon tidak sah" };
  const c = await prisma.customer.findUnique({ where: { phone: n }, select: { name: true } });
  if (!c) return { ok: true, phone: n, known: false };
  return { ok: true, phone: n, known: true, masked: maskName(c.name) };
}

export async function sendOtpAction(phone: string): Promise<{ ok: true } | Err> {
  if (!allowGlobal("phone", 60, TEN_MIN)) return { ok: false, error: BUSY_MESSAGE };
  const n = normalizePhone(phone);
  if (!n) return { ok: false, error: "Nombor telefon tidak sah" };
  // Only registered customers get a code; the answer is the same either way.
  const c = await prisma.customer.findUnique({ where: { phone: n }, select: { id: true } });
  if (!c) return { ok: true };
  try {
    const r = await requestOtp(n, new Date());
    return r.ok ? { ok: true } : { ok: false, error: r.reason };
  } catch (e) {
    console.error("OTP send failed", e);
    return { ok: false, error: "Kod tidak dapat dihantar sekarang" };
  }
}

export async function verifyOtpAction(
  phone: string,
  code: string,
): Promise<{ ok: true; token: string; profile: CheckinProfile | null } | Err> {
  const n = normalizePhone(phone);
  if (!n) return { ok: false, error: "Nombor telefon tidak sah" };
  const r = await verifyOtp(n, code, new Date());
  if (!r.ok) return { ok: false, error: r.reason };
  return { ok: true, token: r.sessionToken, profile: await readCheckinProfile(n, r.sessionToken) };
}

export async function modelsForBrandAction(brand: string): Promise<string[]> {
  return listModels(String(brand));
}

export type CheckinFormInput = SubmitDraftInput["form"];

export async function submitCheckinDraft(
  form: CheckinFormInput,
  signaturePng: string | null,
  secret: DeviceSecret | null,
  otpToken: string | null,
): Promise<{ ok: true; draftId: string; queueNo: string } | Err> {
  if (!allowGlobal("submit", 30, TEN_MIN)) return { ok: false, error: BUSY_MESSAGE };
  try {
    const r = await submitDraft({ form, signaturePng, secret, otpToken });
    return { ok: true, ...r };
  } catch (e) {
    // Only validation messages are public; anything else is logged and hidden.
    if (e instanceof Error && (e as { isCheckinError?: boolean }).isCheckinError) return { ok: false, error: e.message };
    console.error("submitCheckinDraft failed", e);
    return { ok: false, error: "Hantar gagal, sila cuba lagi" };
  }
}
