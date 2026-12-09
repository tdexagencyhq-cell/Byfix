import { createHash, timingSafeEqual } from "node:crypto";

export const TV_TOKEN_MIN_LENGTH = 24;

/** Constant-time check of the TV device token. Fails closed when TV_TOKEN is unset, empty or shorter than 24 characters. */
export function tvTokenValid(k: unknown): boolean {
  const expected = process.env.TV_TOKEN ?? "";
  if (expected.length < TV_TOKEN_MIN_LENGTH || typeof k !== "string" || !k) return false;
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(k), h(expected));
}
