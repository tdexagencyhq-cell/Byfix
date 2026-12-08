import { NextResponse, type NextRequest } from "next/server";
import { getIronSession } from "iron-session";
import { isSessionExpired, sessionOptions, type SessionData } from "@/server/session-policy";

/** Sliding idle timeout: refresh lastSeen on each (non-asset) request while the session is live. */
export async function middleware(req: NextRequest) {
  const res = NextResponse.next();
  if (!req.cookies.has("byfix_staff")) return res;
  const session = await getIronSession<SessionData>(req, res, sessionOptions());
  if (session.staffId && session.lastSeen && session.issuedAt && !isSessionExpired(session.lastSeen, Date.now(), session.issuedAt)) {
    session.lastSeen = Date.now();
    await session.save();
  }
  return res;
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
