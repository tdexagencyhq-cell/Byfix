import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time check of the TV device token. Fails closed when TV_TOKEN is unset/empty. */
export function tvTokenValid(k: unknown): boolean {
  const expected = process.env.TV_TOKEN ?? "";
  if (!expected || typeof k !== "string" || !k) return false;
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(k), h(expected));
}
