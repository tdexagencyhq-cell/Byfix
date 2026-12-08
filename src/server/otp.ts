import { prisma } from "./db";
import { waConfigured } from "./whatsapp/client";
import { WhatsAppOtpSender } from "./whatsapp/otp-sender";
import { normalizePhone } from "@/domain/phone";
import {
  OTP_MAX_ATTEMPTS, OTP_MAX_REQUESTS, OTP_MSG, OTP_REQUEST_WINDOW_MS, OTP_TTL_MS,
  generateCode, hashCode, safeEqual, signSessionToken, verifySessionToken,
} from "@/domain/otp";

export interface OtpSender {
  sendCode(phone: string, code: string): Promise<void>;
}

// Kept on globalThis so route handlers and server actions (separate module graphs in dev) share one instance.
const g = globalThis as unknown as { __fakeOtp?: Map<string, string>; __otpSender?: OtpSender | null };

export class FakeOtpSender implements OtpSender {
  private get codes(): Map<string, string> {
    return (g.__fakeOtp ??= new Map());
  }
  async sendCode(phone: string, code: string) {
    this.codes.set(phone, code);
  }
  last(phone: string): string | undefined {
    return this.codes.get(phone);
  }
}

/** Overrides the OTP sender (tests). Pass null to restore env-based selection. */
export function setOtpSender(s: OtpSender | null): void {
  g.__otpSender = s;
}

export function getOtpSender(): OtpSender {
  if (g.__otpSender) return g.__otpSender;
  if (waConfigured()) return (g.__otpSender = new WhatsAppOtpSender());
  return (g.__otpSender = new FakeOtpSender());
}

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET tidak ditetapkan");
  return s;
}

type Fail = { ok: false; reason: string };

export async function requestOtp(phoneInput: string, now: Date): Promise<{ ok: true } | Fail> {
  const phone = normalizePhone(phoneInput);
  if (!phone) return { ok: false, reason: "Nombor telefon tidak sah" };
  const recent = await prisma.otpCode.count({
    where: { phone, createdAt: { gte: new Date(now.getTime() - OTP_REQUEST_WINDOW_MS) } },
  });
  if (recent >= OTP_MAX_REQUESTS) return { ok: false, reason: OTP_MSG.tooMany };
  const code = generateCode();
  await prisma.otpCode.create({
    data: { phone, codeHash: hashCode(code, phone, secret()), expiresAt: new Date(now.getTime() + OTP_TTL_MS), createdAt: now },
  });
  await getOtpSender().sendCode(phone, code);
  return { ok: true };
}

export async function verifyOtp(
  phoneInput: string,
  code: string,
  now: Date,
): Promise<{ ok: true; sessionToken: string } | Fail> {
  const phone = normalizePhone(phoneInput);
  if (!phone) return { ok: false, reason: OTP_MSG.invalid };
  const row = await prisma.otpCode.findFirst({ where: { phone, consumedAt: null }, orderBy: { createdAt: "desc" } });
  if (!row) return { ok: false, reason: OTP_MSG.invalid };
  if (now.getTime() > row.expiresAt.getTime()) return { ok: false, reason: OTP_MSG.expired };
  // Count the attempt atomically first, so concurrent guesses cannot exceed the limit.
  const { count } = await prisma.otpCode.updateMany({
    where: { id: row.id, consumedAt: null, attempts: { lt: OTP_MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (count !== 1) return { ok: false, reason: OTP_MSG.invalid };
  if (!safeEqual(row.codeHash, hashCode(code.trim(), phone, secret()))) return { ok: false, reason: OTP_MSG.invalid };
  const used = await prisma.otpCode.updateMany({ where: { id: row.id, consumedAt: null }, data: { consumedAt: now } });
  if (used.count !== 1) return { ok: false, reason: OTP_MSG.invalid };
  return { ok: true, sessionToken: signSessionToken(phone, now, secret()) };
}

export interface CheckinProfile {
  customerId: string;
  name: string;
  email: string | null;
  address: string | null;
  activeTicketNumbers: string[];
}

/** True when `token` proves OTP verification for this phone. */
export function isVerified(phoneInput: string, token: string | null | undefined, now = new Date()): boolean {
  const phone = normalizePhone(phoneInput);
  return !!phone && verifySessionToken(token, phone, now, secret());
}

/** The only path that returns a customer's profile to the public page: requires a valid OTP session token. */
export async function readCheckinProfile(
  phoneInput: string,
  token: string | null | undefined,
  now = new Date(),
): Promise<CheckinProfile | null> {
  if (!isVerified(phoneInput, token, now)) throw new Error("Pengesahan kod diperlukan");
  const phone = normalizePhone(phoneInput)!;
  const c = await prisma.customer.findUnique({ where: { phone } });
  if (!c) return null;
  const active = await prisma.ticket.findMany({
    where: { customerId: c.id, status: { notIn: ["SELESAI", "DIBATALKAN"] } },
    orderBy: { createdAt: "desc" },
    select: { number: true },
  });
  return { customerId: c.id, name: c.name, email: c.email, address: c.address, activeTicketNumbers: active.map((t) => t.number) };
}
