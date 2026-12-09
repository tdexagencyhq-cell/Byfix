import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { UserError } from "./errors";
import { can } from "@/domain/permissions";

export const MIN_PASSWORD = 10;
const BCRYPT_COST = 12;

async function requireOwner(staffId: string): Promise<void> {
  const s = await prisma.staff.findUnique({ where: { id: staffId }, select: { roles: true, active: true } });
  if (!s || !s.active || !can(s.roles, "staff.manage")) throw new UserError("Tiada akses");
}

/**
 * Staff changes their own password (current one required). Bumps sessionVersion so every other session
 * ends; returns the new version for the caller to store in its own session.
 */
export async function changeOwnPassword(staffId: string, current: string, next: string): Promise<number> {
  const s = await prisma.staff.findUnique({ where: { id: staffId } });
  if (!s || !s.active) throw new UserError("Tiada akses");
  if (!(await bcrypt.compare(String(current), s.passwordHash))) throw new UserError("Kata laluan semasa salah");
  if (String(next).length < MIN_PASSWORD) throw new UserError(`Kata laluan baharu sekurang-kurangnya ${MIN_PASSWORD} aksara`);
  if (next === current) throw new UserError("Kata laluan baharu mesti berbeza");
  const u = await prisma.staff.update({
    where: { id: staffId },
    data: { passwordHash: await bcrypt.hash(next, BCRYPT_COST), mustChangePassword: false, sessionVersion: { increment: 1 } },
  });
  await prisma.auditLog.create({ data: { staffId, action: "staff.password.change", targetId: staffId } });
  return u.sessionVersion;
}

/** OWNER resets another staff member's password: returns a temporary password (shown once), forced change at next login. */
export async function resetStaffPassword(ownerId: string, targetId: string): Promise<string> {
  await requireOwner(ownerId);
  if (ownerId === targetId) throw new UserError("Gunakan Tukar kata laluan untuk akaun anda sendiri");
  const temp = randomBytes(12).toString("base64url"); // 16 chars
  const { count } = await prisma.staff.updateMany({
    where: { id: targetId },
    data: { passwordHash: await bcrypt.hash(temp, BCRYPT_COST), mustChangePassword: true, sessionVersion: { increment: 1 } },
  });
  if (count !== 1) throw new UserError("Staf tidak dijumpai");
  await prisma.auditLog.create({ data: { staffId: ownerId, action: "staff.password.reset", targetId } });
  return temp;
}

export async function setStaffActive(ownerId: string, targetId: string, active: boolean): Promise<void> {
  await requireOwner(ownerId);
  if (ownerId === targetId) throw new UserError("Anda tidak boleh menukar status akaun sendiri");
  const { count } = await prisma.staff.updateMany({
    where: { id: targetId, active: !active },
    // Deactivation also ends live sessions.
    data: active ? { active: true } : { active: false, sessionVersion: { increment: 1 } },
  });
  if (count !== 1) throw new UserError("Staf tidak dijumpai");
  await prisma.auditLog.create({ data: { staffId: ownerId, action: active ? "staff.reactivate" : "staff.deactivate", targetId } });
}
