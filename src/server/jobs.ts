import { prisma } from "./db";
import { getStorage, type Storage } from "./storage";
import { notifyPartsLate, notifyQuoteReminder } from "./notifications";
import { purgeStaleDrafts } from "./checkin";
import { anonymiseInactive } from "./pdpa";
import { needsReminder } from "@/domain/notify-policy";
import { endOfKlDay } from "@/domain/board";

const DAY_MS = 24 * 60 * 60 * 1000;
const STUCK_MS = 15 * 60 * 1000;
const RETENTION_NO_WARRANTY_MS = 30 * DAY_MS;
const PURGE_BATCH = 200;
const LOCK_KEY = 7_160_001; // arbitrary app-wide advisory lock id for runJobs
export const STUCK_ERROR = "Tergantung — sila hantar semula";

export interface JobResult {
  quoteReminders: number;
  partsLate: number;
  photosPurged: number;
  draftsPurged: number;
  stuckMessages: number;
  anonymised: number;
  otpPurged: number;
  /** True when another run held the lock and nothing was done. */
  skipped?: boolean;
}

/** Logs only the sub-job name and error class: messages may carry phone numbers or links. */
async function isolated(name: string, fn: () => Promise<number>): Promise<number> {
  try {
    return await fn();
  } catch (err) {
    console.error(`Kerja berjadual gagal: ${name} (${err instanceof Error ? err.name : "Error"})`);
    return 0;
  }
}

async function quoteReminders(now: Date): Promise<number> {
  // Latest pending quote per ticket: the same quote notifyQuoteReminder picks (see latestPendingQuote).
  const latest = await prisma.quote.findMany({
    where: { decision: null, autoApproved: false, ticket: { status: "MENUNGGU_KELULUSAN" } },
    orderBy: [{ ticketId: "asc" }, { sentAt: "desc" }],
    distinct: ["ticketId"],
    select: { ticketId: true, sentAt: true, decision: true, remindedAt: true },
  });
  let n = 0;
  for (const q of latest) {
    if (!needsReminder(q, now)) continue;
    const sent = await notifyQuoteReminder(q.ticketId);
    if (sent.some((m) => m.status === "SENT")) n++;
  }
  return n;
}

async function partsLate(now: Date): Promise<number> {
  const tickets = await prisma.ticket.findMany({
    where: { status: "TUNGGU_PART", partsEta: { not: null } },
    select: { id: true, partsEta: true, partsLateNotifiedFor: true },
  });
  let n = 0;
  for (const t of tickets) {
    const eta = t.partsEta!;
    if (now.getTime() < endOfKlDay(eta)) continue; // same rule as the board flag
    if (t.partsLateNotifiedFor?.getTime() === eta.getTime()) continue;
    // Claim this ETA before sending so an overlapping run cannot alert twice.
    const claim = await prisma.ticket.updateMany({
      where: { id: t.id, status: "TUNGGU_PART", partsEta: eta, OR: [{ partsLateNotifiedFor: null }, { partsLateNotifiedFor: { not: eta } }] },
      data: { partsLateNotifiedFor: eta },
    });
    if (claim.count !== 1) continue;
    await notifyPartsLate(t.id);
    n++;
  }
  return n;
}

async function stuckMessages(now: Date): Promise<number> {
  const r = await prisma.outboundMessage.updateMany({
    where: { status: "QUEUED", queuedAt: { lt: new Date(now.getTime() - STUCK_MS) } },
    data: { status: "FAILED", error: STUCK_ERROR },
  });
  return r.count;
}

/** Photos/media are kept for the warranty, or 30 days after payment (else completion) when there is none. */
async function photosPurge(now: Date, storage: Storage): Promise<number> {
  const retentionEnd = new Date(now.getTime() - RETENTION_NO_WARRANTY_MS);
  const tickets = await prisma.ticket.findMany({
    where: {
      status: "SELESAI",
      AND: [
        { OR: [{ photos: { some: {} } }, { quotes: { some: { mediaKeys: { isEmpty: false } } } }] },
        {
          OR: [
            { warrantyEndsAt: { lt: now } },
            { warrantyEndsAt: null, paidAt: { lt: retentionEnd } },
            { warrantyEndsAt: null, paidAt: null, events: { some: { to: "SELESAI", at: { lt: retentionEnd } } } },
          ],
        },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: PURGE_BATCH,
    include: {
      photos: true,
      quotes: { where: { mediaKeys: { isEmpty: false } } },
      events: { where: { to: "SELESAI" }, orderBy: { at: "desc" }, take: 1 },
    },
  });
  let purged = 0;
  for (const t of tickets) {
    const doneAt = t.paidAt ?? t.events[0]?.at ?? null;
    const cutoff = t.warrantyEndsAt ?? (doneAt ? new Date(doneAt.getTime() + RETENTION_NO_WARRANTY_MS) : null);
    if (!cutoff || cutoff.getTime() >= now.getTime()) continue;

    let failed = 0;
    let deleted = 0;
    const okPhotoIds: string[] = [];
    for (const p of t.photos) {
      try {
        await storage.delete(p.storageKey);
        okPhotoIds.push(p.id);
      } catch {
        failed++;
      }
    }
    if (okPhotoIds.length) await prisma.ticketPhoto.deleteMany({ where: { id: { in: okPhotoIds } } });
    deleted += okPhotoIds.length;
    purged += okPhotoIds.length;
    for (const q of t.quotes) {
      const left: string[] = [];
      for (const key of q.mediaKeys) {
        try {
          await storage.delete(key);
          deleted++;
        } catch {
          left.push(key);
          failed++;
        }
      }
      if (left.length !== q.mediaKeys.length) await prisma.quote.update({ where: { id: q.id }, data: { mediaKeys: left } });
    }
    // Check-in signatures are consent evidence and are deliberately kept.
    if (deleted > 0 && failed === 0) await prisma.auditLog.create({ data: { staffId: "system", action: "photos.purge", targetId: t.id } });
  }
  return purged;
}

/** OTP codes are only useful for 5 minutes; rows (with the phone) are kept at most 24 h. */
async function purgeOldOtp(now: Date): Promise<number> {
  const r = await prisma.otpCode.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - DAY_MS) } } });
  return r.count;
}

async function runAll(now: Date, storage: Storage): Promise<JobResult> {
  return {
    quoteReminders: await isolated("quoteReminders", () => quoteReminders(now)),
    partsLate: await isolated("partsLate", () => partsLate(now)),
    photosPurged: await isolated("photosPurged", () => photosPurge(now, storage)),
    draftsPurged: await isolated("draftsPurged", () => purgeStaleDrafts(now, storage)),
    stuckMessages: await isolated("stuckMessages", () => stuckMessages(now)),
    anonymised: await isolated("anonymised", () => anonymiseInactive(now, storage)),
    otpPurged: await isolated("otpPurged", () => purgeOldOtp(now)),
  };
}

/**
 * Runs all scheduled jobs. A transaction-scoped Postgres advisory lock stops overlapping runs
 * (returns zero counts with skipped: true when another run holds it); sends are also claimed with conditional updates.
 */
export async function runJobs(now: Date, storage: Storage = getStorage()): Promise<JobResult> {
  return prisma.$transaction(
    async (tx) => {
      const [{ got }] = await tx.$queryRaw<{ got: boolean }[]>`SELECT pg_try_advisory_xact_lock(${LOCK_KEY}) AS got`;
      if (!got) return { quoteReminders: 0, partsLate: 0, photosPurged: 0, draftsPurged: 0, stuckMessages: 0, anonymised: 0, otpPurged: 0, skipped: true };
      return runAll(now, storage);
    },
    { timeout: 10 * 60_000, maxWait: 10_000 },
  );
}
