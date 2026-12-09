/** Settings production must not start without (Ruling R20). Pure: pass the environment in. */
export const REQUIRED_IN_PRODUCTION = ["GOOGLE_REVIEW_URL"] as const;

export function missingProductionConfig(env: Record<string, string | undefined>): string[] {
  return REQUIRED_IN_PRODUCTION.filter((k) => !(env[k] ?? "").trim());
}

/** Throws in production when a required setting is empty, so the server refuses to start. */
export function assertProductionConfig(env: Record<string, string | undefined> = process.env): void {
  if (env.NODE_ENV !== "production") return;
  const missing = missingProductionConfig(env);
  if (missing.length) {
    throw new Error(`Konfigurasi produksi tidak lengkap: ${missing.join(", ")} mesti ditetapkan (lihat docs/DEPLOY.md)`);
  }
}

export const REVIEW_URL_MISSING = "GOOGLE_REVIEW_URL belum ditetapkan; mesej Selesai tidak dihantar";
