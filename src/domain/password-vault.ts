/**
 * Device password vault: AES-256-GCM sealing of customer device secrets.
 * Sealed format: `v1.<iv>.<tag>.<ciphertext>`, each part base64url.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type DeviceSecret =
  | { kind: "PIN"; value: string }
  | { kind: "PATTERN"; points: number[] } // 0–8 on a 3×3 grid, unique, min 4 points
  | { kind: "TEXT"; value: string };

const VERSION = "v1";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MIN_PATTERN_POINTS = 4;

function assertKey(key: Buffer): void {
  if (key.length !== KEY_BYTES) throw new Error("Kunci vault mesti 32 bait");
}

function assertSecret(s: DeviceSecret): void {
  if (s.kind !== "PATTERN") return;
  const { points } = s;
  if (points.length < MIN_PATTERN_POINTS) throw new Error("Corak mesti sekurang-kurangnya 4 titik");
  const seen = new Set<number>();
  for (const p of points) {
    if (!Number.isInteger(p) || p < 0 || p > 8) throw new Error("Titik corak mesti 0–8");
    if (seen.has(p)) throw new Error("Titik corak tidak boleh berulang");
    seen.add(p);
  }
}

/** Encrypts a device secret with a fresh random IV. Output is not deterministic. */
export function sealSecret(s: DeviceSecret, key: Buffer): string {
  assertKey(key);
  assertSecret(s);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(s), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(".");
}

/** Decrypts and authenticates a sealed secret. Throws on bad format, wrong key or tampering. */
export function openSecret(sealed: string, key: Buffer): DeviceSecret {
  assertKey(key);
  const parts = sealed.split(".");
  if (parts.length !== 4) throw new Error("Format rahsia tidak sah");
  const [version, ivPart, tagPart, ctPart] = parts;
  if (version !== VERSION) throw new Error("Versi rahsia tidak disokong");
  const iv = Buffer.from(ivPart, "base64url");
  const tag = Buffer.from(tagPart, "base64url");
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new Error("Format rahsia tidak sah");
  const ciphertext = Buffer.from(ctPart, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]); // throws on auth failure
  const secret = JSON.parse(plain.toString("utf8")) as DeviceSecret;
  assertSecret(secret);
  return secret;
}
