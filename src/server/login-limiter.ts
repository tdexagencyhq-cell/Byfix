/**
 * In-memory login rate limiter: 5 failed attempts per username within 15 minutes.
 * NOTE: state lives in process memory. That is acceptable for a single-instance
 * shop app; it resets on restart and is not shared across multiple instances.
 */
export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60_000;
export const MAX_KEYS = 1000;

export function createLoginLimiter(now: () => number = Date.now) {
  const failures = new Map<string, number[]>();
  const key = (u: string) => u.trim().toLowerCase();
  /** Drop expired entries; if still over the cap, evict the oldest keys. */
  const sweep = () => {
    for (const [k, list] of failures) {
      const live = list.filter((t) => now() - t <= WINDOW_MS);
      if (live.length) failures.set(k, live);
      else failures.delete(k);
    }
    while (failures.size > MAX_KEYS) failures.delete(failures.keys().next().value as string);
  };
  const recent = (u: string) => {
    const list = (failures.get(key(u)) ?? []).filter((t) => now() - t <= WINDOW_MS);
    if (list.length) failures.set(key(u), list);
    else failures.delete(key(u));
    return list;
  };
  return {
    isBlocked: (u: string) => recent(u).length >= MAX_FAILURES,
    recordFailure(u: string) {
      sweep();
      failures.set(key(u), [...recent(u), now()]);
      while (failures.size > MAX_KEYS) failures.delete(failures.keys().next().value as string);
    },
    size: () => failures.size,
    reset(u: string) {
      failures.delete(key(u));
    },
  };
}

const g = globalThis as unknown as { __loginLimiter?: ReturnType<typeof createLoginLimiter> };
export const loginLimiter = (g.__loginLimiter ??= createLoginLimiter());
