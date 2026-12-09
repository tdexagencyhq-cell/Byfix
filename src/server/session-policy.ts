/** Sessions expire after 30 minutes without activity (sliding). */
export const IDLE_MS = 30 * 60_000;

/** Absolute lifetime: a session is cut off 12 hours after login regardless of activity. */
export const MAX_AGE_MS = 12 * 60 * 60_000;

export function isSessionExpired(lastSeen: number, now: number = Date.now(), issuedAt?: number): boolean {
  if (now - lastSeen > IDLE_MS) return true;
  return issuedAt !== undefined && now - issuedAt > MAX_AGE_MS;
}

export const SESSION_COOKIE = "byfix_staff";

/** `sv` is the staff sessionVersion at login; a password change/reset bumps it and ends older sessions. */
export type SessionData = { staffId?: string; lastSeen?: number; issuedAt?: number; sv?: number };

export function sessionOptions() {
  const password = process.env.SESSION_SECRET;
  if (!password || password.length < 32) throw new Error("SESSION_SECRET mesti sekurang-kurangnya 32 aksara");
  return {
    password,
    cookieName: SESSION_COOKIE,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
  };
}
