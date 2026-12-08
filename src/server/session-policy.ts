/** Sessions expire after 30 minutes without activity (sliding). */
export const IDLE_MS = 30 * 60_000;

export function isSessionExpired(lastSeen: number, now: number = Date.now()): boolean {
  return now - lastSeen > IDLE_MS;
}

export const SESSION_COOKIE = "byfix_staff";

export type SessionData = { staffId?: string; lastSeen?: number };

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
