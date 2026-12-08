import { normalizePhone } from "@/domain/phone";

export type SearchKind =
  | { kind: "imei"; value: string }
  | { kind: "ticket"; value: string }
  | { kind: "phone"; value: string; exact: boolean }
  | { kind: "name"; value: string }
  | { kind: "empty" };

/** Classifies a search box input: IMEI, ticket number, phone, else name (min 2 chars). */
export function classifyQuery(input: string): SearchKind {
  const q = input.trim();
  if (!q) return { kind: "empty" };
  const compact = q.replace(/[\s-]/g, "");
  if (/^\d{15}$/.test(compact)) return { kind: "imei", value: compact };
  if (/^R-\d{4}-\d{4,}$/i.test(q)) return { kind: "ticket", value: q.toUpperCase() };
  const phone = normalizePhone(q);
  if (phone) return { kind: "phone", value: phone, exact: true };
  if (/^[\d\s+-]+$/.test(q)) {
    const digits = q.replace(/\D/g, "");
    return digits.length >= 4 ? { kind: "phone", value: digits, exact: false } : { kind: "empty" };
  }
  return q.length >= 2 ? { kind: "name", value: q } : { kind: "empty" };
}

export const PRESET_TAGS = ["VIP", "Korporat", "Pernah komplen"] as const;
export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 30;

/** Returns the cleaned tag list after adding `raw`, or an error message in BM. */
export function addTagTo(tags: string[], raw: string): { ok: true; tags: string[] } | { ok: false; error: string } {
  const tag = raw.trim().replace(/\s+/g, " ");
  if (!tag) return { ok: false, error: "Tag tidak boleh kosong" };
  if (tag.length > MAX_TAG_LENGTH) return { ok: false, error: `Tag maksimum ${MAX_TAG_LENGTH} aksara` };
  if (tags.some((t) => t.toLowerCase() === tag.toLowerCase())) return { ok: false, error: "Tag sudah ada" };
  if (tags.length >= MAX_TAGS) return { ok: false, error: `Maksimum ${MAX_TAGS} tag setiap pelanggan` };
  return { ok: true, tags: [...tags, tag] };
}
