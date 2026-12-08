export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const PHASES = ["BEFORE", "AFTER", "QUOTE"] as const;
export type Phase = (typeof PHASES)[number];

export type UploadCheck = { ok: true; phase: Phase } | { ok: false; error: string; status: number };

export function validateUpload(file: { type: string; size: number }, phase: string | null): UploadCheck {
  if (!phase || !(PHASES as readonly string[]).includes(phase)) return { ok: false, error: "Fasa tidak sah", status: 400 };
  if (!(ALLOWED_TYPES as readonly string[]).includes(file.type)) {
    return { ok: false, error: "Jenis fail mesti JPEG, PNG atau WebP", status: 415 };
  }
  if (file.size <= 0) return { ok: false, error: "Fail kosong", status: 400 };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: "Fail melebihi 5 MB", status: 413 };
  return { ok: true, phase: phase as Phase };
}
