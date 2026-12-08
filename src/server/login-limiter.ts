/**
 * In-memory login rate limiter: 5 failed attempts per username within 15 minutes.
 * NOTE: state lives in process memory. That is acceptable for a single-instance
 * shop app; it resets on restart and is not shared across multiple instances.
 */
export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60_000;

export function createLoginLimiter(now: () => number = Date.now) {
  const failures = new Map<string, number[]>();
  const key = (u: string) => u.trim().toLowerCase();
  const recent = (u: string) => {
    const list = (failures.get(key(u)) ?? []).filter((t) => now() - t <= WINDOW_MS);
    if (list.length) failures.set(key(u), list);
    else failures.delete(key(u));
    return list;
  };
  return {
    isBlocked: (u: string) => recent(u).length >= MAX_FAILURES,
    recordFailure(u: string) {
      failures.set(key(u), [...recent(u), now()]);
    },
    reset(u: string) {
      failures.delete(key(u));
    },
  };
}

const g = globalThis as unknown as { __loginLimiter?: ReturnType<typeof createLoginLimiter> };
export const loginLimiter = (g.__loginLimiter ??= createLoginLimiter());
