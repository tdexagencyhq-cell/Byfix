import { describe, expect, test, vi, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeStorage, LocalDiskStorage, signKey, verifySignature, makeObjectKey } from "@/server/storage";

const SECRET = "test-secret-at-least-32-characters-long!!";

afterEach(() => vi.useRealTimers());

describe("signed urls", () => {
  test("valid signature verifies", () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    const sig = signKey("before/2026/12/a.jpg", exp, SECRET);
    expect(verifySignature("before/2026/12/a.jpg", exp, sig, SECRET)).toBe(true);
  });
  test("expired is rejected", () => {
    const exp = Math.floor(Date.now() / 1000) - 1;
    const sig = signKey("k.jpg", exp, SECRET);
    expect(verifySignature("k.jpg", exp, sig, SECRET)).toBe(false);
  });
  test("tampered key, exp or sig is rejected", () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    const sig = signKey("k.jpg", exp, SECRET);
    expect(verifySignature("other.jpg", exp, sig, SECRET)).toBe(false);
    expect(verifySignature("k.jpg", exp + 100, sig, SECRET)).toBe(false);
    expect(verifySignature("k.jpg", exp, sig.slice(0, -2) + "xx", SECRET)).toBe(false);
    expect(verifySignature("k.jpg", exp, "", SECRET)).toBe(false);
    expect(verifySignature("k.jpg", exp, sig, "another-secret-another-secret-123456")).toBe(false);
  });
});

describe("LocalDiskStorage", () => {
  test("put/get/delete and signedUrl", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "byfix-"));
    try {
      const s = new LocalDiskStorage(dir, SECRET);
      await s.put("before/2026/12/x.jpg", Buffer.from("abc"), "image/jpeg");
      expect((await s.get("before/2026/12/x.jpg"))?.toString()).toBe("abc");
      const url = await s.signedUrl("before/2026/12/x.jpg", 60);
      expect(url).toMatch(/^\/api\/files\/before\/2026\/12\/x\.jpg\?exp=\d+&sig=/);
      await s.delete("before/2026/12/x.jpg");
      expect(await s.get("before/2026/12/x.jpg")).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  test("rejects path traversal keys", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "byfix-"));
    try {
      const s = new LocalDiskStorage(dir, SECRET);
      await expect(s.put("../evil.jpg", Buffer.from("x"), "image/jpeg")).rejects.toThrow();
      expect(await s.get("../evil.jpg")).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("FakeStorage and keys", () => {
  test("in-memory roundtrip", async () => {
    const s = new FakeStorage();
    await s.put("a", Buffer.from("1"), "image/jpeg");
    expect((await s.get("a"))?.toString()).toBe("1");
    await s.delete("a");
    expect(await s.get("a")).toBeNull();
  });
  test("makeObjectKey format", () => {
    expect(makeObjectKey("BEFORE", new Date("2026-12-07T00:00:00Z"), "u-1")).toBe("before/2026/12/u-1.jpg");
  });
});

describe("fail closed and files route", () => {
  test("empty secret never verifies or signs", async () => {
    expect(() => signKey("k.jpg", 9999999999, "")).toThrow();
    expect(verifySignature("k.jpg", 9999999999, "anything", "")).toBe(false);
    await expect(new LocalDiskStorage("/tmp/x", "").signedUrl("k.jpg", 60)).rejects.toThrow();
  });
  test("malformed percent-encoding gives 404, not 500", async () => {
    const { GET } = await import("@/app/api/files/[...key]/route");
    const res = await GET(new Request("http://x/api/files/%E0%A4%A?exp=1&sig=a"), { params: Promise.resolve({ key: ["%E0%A4%A"] }) });
    expect(res.status).toBe(404);
  });
});
