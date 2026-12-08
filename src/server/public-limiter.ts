/**
 * Global in-memory limiter for public (unauthenticated) actions.
 * Single-instance only: counters live in this process and reset on restart; use a shared store if scaled out.
 */
const g = globalThis as unknown as { __pubHits?: Map<string, number[]> };

export const BUSY_MESSAGE = "Sistem sibuk, sila cuba sebentar lagi";

/** Returns true if the call is allowed (and records it). */
export function allowGlobal(bucket: string, max: number, windowMs: number, now = Date.now()): boolean {
  const m: Map<string, number[]> = (g.__pubHits ??= new Map<string, number[]>());
  const hits = (m.get(bucket) ?? []).filter((t) => t > now - windowMs);
  if (hits.length >= max) {
    m.set(bucket, hits);
    return false;
  }
  hits.push(now);
  m.set(bucket, hits);
  return true;
}

export function resetPublicLimiter(): void {
  g.__pubHits = new Map();
}
