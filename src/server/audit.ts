import { prisma } from "./db";

/** Minimal audit trail. Task 18 extends this (profile views, exports, password reveals). */
export async function audit(staffId: string, action: string, targetId: string): Promise<void> {
  await prisma.auditLog.create({ data: { staffId, action, targetId } });
}
