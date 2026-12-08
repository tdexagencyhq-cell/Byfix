import { randomBytes } from "node:crypto";
import { describe, test, expect } from "vitest";
import { sealSecret, openSecret, type DeviceSecret } from "@/domain/password-vault";

const key = randomBytes(32);

describe("password vault", () => {
  test("roundtrip pattern", () =>
    expect(openSecret(sealSecret({ kind: "PATTERN", points: [0, 4, 8, 5] }, key), key)).toEqual({
      kind: "PATTERN",
      points: [0, 4, 8, 5],
    }));

  test("roundtrip PIN and TEXT", () => {
    const pin: DeviceSecret = { kind: "PIN", value: "1234" };
    const text: DeviceSecret = { kind: "TEXT", value: "Kata laluan ✓ 123!" };
    expect(openSecret(sealSecret(pin, key), key)).toEqual(pin);
    expect(openSecret(sealSecret(text, key), key)).toEqual(text);
  });

  test("tamper detected", () => {
    const s = sealSecret({ kind: "PIN", value: "1234" }, key);
    const [v, iv, tag, ct] = s.split(".");
    const bytes = Buffer.from(ct, "base64url");
    bytes[0] ^= 0x01; // flip one bit of the ciphertext
    expect(() => openSecret([v, iv, tag, bytes.toString("base64url")].join("."), key)).toThrow();
  });

  test("same secret seals differently", () =>
    expect(sealSecret({ kind: "PIN", value: "1" }, key)).not.toBe(
      sealSecret({ kind: "PIN", value: "1" }, key),
    ));

  test("wrong key throws", () => {
    const s = sealSecret({ kind: "PIN", value: "1234" }, key);
    expect(() => openSecret(s, randomBytes(32))).toThrow();
  });

  test("wrong version prefix throws", () => {
    const s = sealSecret({ kind: "PIN", value: "1234" }, key);
    expect(() => openSecret("v2" + s.slice(2), key)).toThrow();
  });

  test("malformed input throws", () => {
    expect(() => openSecret("not-a-secret", key)).toThrow();
    expect(() => openSecret("v1.a.b", key)).toThrow();
  });

  test("key must be 32 bytes", () => {
    expect(() => sealSecret({ kind: "PIN", value: "1" }, randomBytes(16))).toThrow();
    expect(() => openSecret("v1.a.b.c", randomBytes(31))).toThrow();
  });

  test("invalid pattern points throw", () => {
    expect(() => sealSecret({ kind: "PATTERN", points: [0, 1, 2] }, key)).toThrow(); // < 4
    expect(() => sealSecret({ kind: "PATTERN", points: [0, 1, 2, 9] }, key)).toThrow(); // out of range
    expect(() => sealSecret({ kind: "PATTERN", points: [0, 1, -1, 3] }, key)).toThrow(); // negative
    expect(() => sealSecret({ kind: "PATTERN", points: [0, 1, 1, 3] }, key)).toThrow(); // duplicate
    expect(() => sealSecret({ kind: "PATTERN", points: [0, 1, 2.5, 3] }, key)).toThrow(); // non-integer
  });
});
