import type { Prisma, QueueEntry } from "@prisma/client";
import { prisma } from "./db";
import { queueNumber } from "@/domain/checkin";

const KL_MS = 8 * 3600_000; // Asia/Kuala_Lumpur is UTC+8 with no DST

/** The Asia/Kuala_Lumpur calendar date (YYYY-MM-DD) containing `now`. */
export function klDay(now: Date): string {
  return new Date(now.getTime() + KL_MS).toISOString().slice(0, 10);
}

/**
 * Issues the next queue number of the KL day: A001 upward, A1000 after A999 (no wrap).
 * The per-day counter row is incremented atomically, so concurrent callers never get the same number.
 * Pass `tx` to issue inside a caller's transaction.
 */
export async function issueQueueNumber(
  now: Date,
  opts: { draftId?: string; tx?: Prisma.TransactionClient } = {},
): Promise<QueueEntry> {
  const run = async (db: Prisma.TransactionClient) => {
    const day = klDay(now);
    const rows = await db.$queryRaw<{ last: number }[]>`
      INSERT INTO "QueueCounter" (day, last) VALUES (${day}, 1)
      ON CONFLICT (day) DO UPDATE SET last = "QueueCounter".last + 1
      RETURNING last`;
    const seq = rows[0].last;
    return db.queueEntry.create({
      data: { day, seq, number: queueNumber(seq - 1), draftId: opts.draftId, createdAt: now },
    });
  };
  return opts.tx ? run(opts.tx) : prisma.$transaction(run);
}

/** Links the queue entry of a draft to the ticket created from it. */
export async function linkQueueTicket(draftId: string, ticketId: string): Promise<void> {
  await prisma.queueEntry.updateMany({ where: { draftId }, data: { ticketId } });
}

/**
 * Calls the oldest waiting entry of today: it becomes DILAYAN and the previously served one becomes SELESAI.
 * Callers are serialised by a transaction-scoped advisory lock, so two counters pressing at once
 * never call the same entry, and a fresh call is never completed by a racing one.
 * Returns null (changing nothing) when nobody is waiting.
 */
export async function callNext(_staffId: string, now: Date = new Date()): Promise<QueueEntry | null> {
  const day = klDay(now);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"queue-call:" + day}))`;
    const next = await tx.queueEntry.findFirst({ where: { day, status: "MENUNGGU" }, orderBy: { seq: "asc" } });
    if (!next) return null;
    await tx.queueEntry.updateMany({ where: { day, status: "DILAYAN" }, data: { status: "SELESAI" } });
    return tx.queueEntry.update({ where: { id: next.id }, data: { status: "DILAYAN", calledAt: now } });
  });
}

export interface TvState {
  serving: string | null;
  next: string[];
  readyForPickup: string[];
  avgWaitMin: number;
}

const NEXT_MAX = 3;
const READY_MAX = 20;

/** Public display state. Queue and ticket numbers only: no names, models or other personal data (PDPA). */
export async function tvState(now: Date): Promise<TvState> {
  const day = klDay(now);
  const [serving, waiting, called, ready] = await Promise.all([
    prisma.queueEntry.findFirst({ where: { day, status: "DILAYAN" }, orderBy: { calledAt: "desc" } }),
    prisma.queueEntry.findMany({ where: { day, status: "MENUNGGU" }, orderBy: { seq: "asc" }, take: NEXT_MAX }),
    prisma.queueEntry.findMany({ where: { day, calledAt: { not: null } }, select: { createdAt: true, calledAt: true } }),
    prisma.ticket.findMany({
      where: { status: "SIAP_DIAMBIL" },
      select: { number: true, createdAt: true, events: { where: { to: "SIAP_DIAMBIL" }, orderBy: { at: "desc" }, take: 1, select: { at: true } } },
    }),
  ]);
  const avgWaitMin = called.length
    ? Math.round(called.reduce((s, e) => s + (e.calledAt!.getTime() - e.createdAt.getTime()), 0) / called.length / 60_000)
    : 0;
  const readyForPickup = ready
    .map((t) => ({ number: t.number, at: (t.events[0]?.at ?? t.createdAt).getTime() }))
    .sort((a, b) => a.at - b.at || a.number.localeCompare(b.number))
    .slice(0, READY_MAX)
    .map((t) => t.number);
  return { serving: serving?.number ?? null, next: waiting.map((w) => w.number), readyForPickup, avgWaitMin };
}

/** Today's entries for the counter list. */
export async function listQueueToday(now: Date = new Date()) {
  return prisma.queueEntry.findMany({ where: { day: klDay(now) }, orderBy: { seq: "asc" } });
}
