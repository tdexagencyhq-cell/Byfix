import { describe, expect, test } from "vitest";
import { validateUpload, MAX_UPLOAD_BYTES } from "@/server/upload-validation";

describe("validateUpload", () => {
  test("accepts jpeg/png/webp within limit", () => {
    for (const t of ["image/jpeg", "image/png", "image/webp"]) {
      expect(validateUpload({ type: t, size: 1000 }, "BEFORE")).toEqual({ ok: true, phase: "BEFORE" });
    }
  });
  test("rejects other types", () => {
    const r = validateUpload({ type: "application/pdf", size: 10 }, "BEFORE");
    expect(r.ok).toBe(false);
  });
  test("rejects > 5MB and empty", () => {
    expect(validateUpload({ type: "image/jpeg", size: MAX_UPLOAD_BYTES + 1 }, "AFTER").ok).toBe(false);
    expect(validateUpload({ type: "image/jpeg", size: MAX_UPLOAD_BYTES }, "AFTER").ok).toBe(true);
    expect(validateUpload({ type: "image/jpeg", size: 0 }, "AFTER").ok).toBe(false);
  });
  test("rejects bad phase", () => {
    expect(validateUpload({ type: "image/jpeg", size: 10 }, "HACK").ok).toBe(false);
    expect(validateUpload({ type: "image/jpeg", size: 10 }, null).ok).toBe(false);
  });
});
