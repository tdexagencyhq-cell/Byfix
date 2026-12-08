import { createHmac, timingSafeEqual } from "node:crypto";

/** HMAC-SHA256 as base64url. Shared by signed file URLs and signed quote-link params. */
export function hmac(data: string, secret: string): string {
  if (!secret) throw new Error("SESSION_SECRET tidak ditetapkan");
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function hmacEquals(data: string, sig: string, secret: string): boolean {
  if (!secret || !sig) return false;
  const expected = Buffer.from(hmac(data, secret));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
