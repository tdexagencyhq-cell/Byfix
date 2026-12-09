import "server-only";
import { cookies } from "next/headers";
import { redirect, forbidden } from "next/navigation";
import { getIronSession } from "iron-session";
import { prisma } from "@/server/db";
import { can, type Action, type Role } from "@/domain/permissions";
import { isSessionExpired, sessionOptions, type SessionData } from "@/server/session-policy";

export type StaffSession = { id: string; name: string; roles: Role[] };

export async function getSession() {
  return getIronSession<SessionData>(await cookies(), sessionOptions());
}

type Loaded = StaffSession & { privacyPledgedAt: Date | null; mustChangePassword: boolean };

async function load(): Promise<Loaded | null> {
  const session = await getSession();
  if (!session.staffId || !session.lastSeen || !session.issuedAt) return null;
  if (isSessionExpired(session.lastSeen, Date.now(), session.issuedAt)) return null;
  const staff = await prisma.staff.findUnique({ where: { id: session.staffId } });
  if (!staff || !staff.active) return null;
  if ((session.sv ?? 0) !== staff.sessionVersion) return null; // password changed or reset since this login
  return { id: staff.id, name: staff.name, roles: staff.roles, privacyPledgedAt: staff.privacyPledgedAt, mustChangePassword: staff.mustChangePassword };
}

/** Current staff (no pledge requirement), or null if not logged in / expired / deactivated. */
export async function getStaff(): Promise<StaffSession | null> {
  const s = await load();
  return s && { id: s.id, name: s.name, roles: s.roles };
}

/** For /ikrar and /kata-laluan: staff plus pledge and forced-password-change state. */
export async function getStaffForPledge() {
  return load();
}

/**
 * Guard for staff pages: redirects to /login, forces the privacy pledge (/ikrar),
 * and renders the "Tiada akses" 403 page when the role lacks `action`.
 */
export async function requireStaff(action?: Action): Promise<StaffSession> {
  const s = await load();
  if (!s) redirect("/login");
  if (s.mustChangePassword) redirect("/kata-laluan");
  if (!s.privacyPledgedAt) redirect("/ikrar");
  if (action && !can(s.roles, action)) forbidden();
  return { id: s.id, name: s.name, roles: s.roles };
}
