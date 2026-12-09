/** Runs once when the Next.js server starts: refuse to start production with missing required settings (R20). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // `next build` also loads this file; only a running server must have the live settings.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { assertProductionConfig } = await import("./server/config");
  try {
    assertProductionConfig();
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
}
