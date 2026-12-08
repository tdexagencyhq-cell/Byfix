/** OTP rules and signed session tokens. Pure (secret is passed in); client-safe except crypto use. */
import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const OTP_TTL_MS = 5 * 60_000;
export const OTP_MAX_REQUESTS = 3;
export const OTP_REQUEST_WINDOW_MS = 15 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_SESSION_TTL_MS = 15 * 60_000;

export const OTP_MSG = {
  tooMany: "Terlalu banyak cubaan, cuba lagi sebentar",
  invalid: "Kod tidak sah",
  expired: "Kod telah tamat tempoh",
} as const;

/** "Ahmad Ali" -> "A*** A***" (first letter of each word). */
export function maskName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => `${Array.from(w)[0].toUpperCase()}***`)
    .join(" ");
}

export function generateCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashCode(code: string, phone: string, secret: string): string {
  if (!secret) throw new Error("SESSION_SECRET tidak ditetapkan");
  return createHash("sha256").update(`${code}${phone}${secret}`).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function mac(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(`otp-session\n${payload}`).digest("base64url");
}

/** Short-lived token proving that `phone` received an OTP. Format `<expMs>.<hmac>`; bound to the phone. */
export function signSessionToken(phone: string, now: Date, secret: string): string {
  if (!secret) throw new Error("SESSION_SECRET tidak ditetapkan");
  const exp = String(now.getTime() + OTP_SESSION_TTL_MS);
  return `${exp}.${mac(`${phone}.${exp}`, secret)}`;
}

export function verifySessionToken(token: string | null | undefined, phone: string, now: Date, secret: string): boolean {
  if (!token || !secret) return false;
  const [exp, sig, extra] = token.split(".");
  if (!exp || !sig || extra !== undefined || !/^\d+$/.test(exp)) return false;
  if (now.getTime() > Number(exp)) return false;
  return safeEqual(sig, mac(`${phone}.${exp}`, secret));
}
