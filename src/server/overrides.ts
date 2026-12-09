import type { Override, Prisma } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";
import { audit } from "./audit";
import { can, type Role } from "@/domain/permissions";
import { isOverridableGuard, OVERRIDE_MIN_REASON, OVERRIDE_TTL_MS, type OverridableGuard } from "@/domain/warnings";

export const OVERRIDE_INVALID = "Override tidak sah atau telah digunakan";

/** Creates a single-use override (10 minutes, one guard). Needs `guard.override`; writes an audit entry. */
export async function overrideGuard(input: { staffId: string; guard: string; reason: string; ticketId?: string }): Promise<Override> {
  const staff = await prisma.staff.findUnique({ where: { id: input.staffId } });
  if (!staff || !staff.active || !can(staff.roles as Role[], "guard.override")) throw new UserError("Tiada akses");
  if (!isOverridableGuard(input.guard)) throw new UserError("Syarat ini tidak boleh di-override");
  const reason = input.reason.trim();
  if (reason.length < OVERRIDE_MIN_REASON) throw new UserError(`Nyatakan sebab (sekurang-kurangnya ${OVERRIDE_MIN_REASON} aksara)`);
  if (input.ticketId) {
    const t = await prisma.ticket.findUnique({ where: { id: input.ticketId }, select: { id: true } });
    if (!t) throw new UserError("Tiket tidak dijumpai");
  }
  const o = await prisma.override.create({ data: { staffId: staff.id, guard: input.guard, reason, ticketId: input.ticketId } });
  await audit(staff.id, "OVERRIDE_GUARD", o.id);
  return o;
}

/**
 * Atomically consumes an override inside `tx`. Valid only if it matches the failing guard, is unused,
 * younger than 10 minutes and (when bound) belongs to this ticket. Binds it to the ticket afterwards.
 */
export async function consumeOverride(tx: Prisma.TransactionClient, overrideId: string, guard: OverridableGuard, ticketId: string, actorId: string): Promise<void> {
  const now = new Date();
  // Bound to the consumer: the creator, or anyone who may override themselves.
  const row = await tx.override.findUnique({ where: { id: overrideId }, select: { staffId: true } });
  if (!row) throw new UserError(OVERRIDE_INVALID);
  if (row.staffId !== actorId) {
    const actor = await tx.staff.findUnique({ where: { id: actorId }, select: { roles: true, active: true } });
    if (!actor || !actor.active || !can(actor.roles as Role[], "guard.override")) throw new UserError(OVERRIDE_INVALID);
  }
  const { count } = await tx.override.updateMany({
    where: {
      id: overrideId,
      guard,
      usedAt: null,
      at: { gt: new Date(now.getTime() - OVERRIDE_TTL_MS) },
      OR: [{ ticketId: null }, { ticketId }],
    },
    data: { usedAt: now, ticketId },
  });
  if (count !== 1) throw new UserError(OVERRIDE_INVALID);
}
