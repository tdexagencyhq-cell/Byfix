/** Template names and ordered parameter names, as submitted to Meta (language ms). */
export const TEMPLATES = {
  byfix_diterima: ["nama", "no_tiket", "model", "anggaran_siap", "link_status"],
  byfix_kelulusan: ["no_tiket", "model", "harga_baru", "link_kelulusan"],
  byfix_kelulusan_ingat: ["no_tiket", "link_kelulusan"],
  byfix_tambahan_auto: ["no_tiket", "perkara", "harga", "jumlah_baru", "link_status"],
  byfix_tunggu_part: ["no_tiket", "tarikh_anggaran", "link_status"],
  byfix_part_lewat: ["no_tiket", "link_status"],
  byfix_siap: ["no_tiket", "model", "baki", "link_status"],
  byfix_tidak_dapat: ["no_tiket", "model", "caj", "link_status"],
  byfix_selesai: ["no_tiket", "jumlah", "waranti_hingga", "link_status", "link_review"],
  /** Authentication category. */
  byfix_kod: ["kod"],
} as const;

export type TemplateName = keyof typeof TEMPLATES;

/** Orders named values into the positional params Meta expects. Missing values become "". */
export function buildParams<N extends TemplateName>(name: N, values: Record<(typeof TEMPLATES)[N][number], string>): string[] {
  return (TEMPLATES[name] as readonly string[]).map((k) => (values as Record<string, string>)[k] ?? "");
}
