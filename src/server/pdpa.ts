import PDFDocument from "pdfkit";
import { Prisma, type DataRequestKind, type Incident } from "@prisma/client";
import { prisma } from "./db";
import { audit } from "./audit";
import { recordConsent } from "./consent";
import { UserError } from "./errors";
import { getStorage, type Storage } from "./storage";
import { can, type Role } from "@/domain/permissions";
import { formatRM } from "@/domain/money";

const HOUR_MS = 3600e3;
const DAY_MS = 24 * HOUR_MS;
export const COMMISSIONER_WINDOW_MS = 72 * HOUR_MS;
export const SUBJECTS_WINDOW_MS = 7 * DAY_MS;
/** Customers inactive this long (no ticket, ticket activity or inbound message) are anonymised. */
export const INACTIVE_YEARS = 3;
export const ANON_NAME = "Dianonimkan";
export const ANON_BODY = "[dipadam]";

/** Commissioner: 72h after discovery. Data subjects: 7 days after the Commissioner was notified. */
export function incidentDeadlines(i: Pick<Incident, "discoveredAt" | "commissionerNotifiedAt">): { commissionerBy: Date; subjectsBy: Date | null } {
  return {
    commissionerBy: new Date(i.discoveredAt.getTime() + COMMISSIONER_WINDOW_MS),
    subjectsBy: i.commissionerNotifiedAt ? new Date(i.commissionerNotifiedAt.getTime() + SUBJECTS_WINDOW_MS) : null,
  };
}

async function requireExporter(staffId: string): Promise<void> {
  const s = await prisma.staff.findUnique({ where: { id: staffId }, select: { roles: true, active: true } });
  if (!s || !s.active || !can(s.roles as Role[], "customer.export")) throw new UserError("Tiada akses");
}

const dt = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/**
 * Everything we hold about a customer, for an access/portability request. Excludes sealed device secrets,
 * pattern data, staff notes, cost and margin. Requires customer.export (OWNER, MANAGER) and is audited.
 */
export async function exportCustomerData(customerId: string, staffId: string): Promise<{ json: object; pdf: Buffer }> {
  await requireExporter(staffId);
  const c = await prisma.customer.findUnique({
    where: { id: customerId },
    select: {
      id: true, name: true, phone: true, email: true, address: true, source: true, sourceOther: true, tags: true, createdAt: true, anonymisedAt: true,
      dataRequests: { orderBy: { receivedAt: "asc" }, select: { kind: true, receivedAt: true, completedAt: true } },
      consents: { orderBy: { at: "asc" }, select: { kind: true, granted: true, noticeVersion: true, source: true, at: true } },
      tickets: {
        orderBy: { createdAt: "asc" },
        select: {
          number: true, brand: true, model: true, imei: true, problems: true, howDamaged: true, wasWet: true, altPhone: true, altRelation: true,
          status: true, agreedSen: true, depositSen: true, paymentSen: true, paymentMethod: true, warrantyMonths: true, warrantyEndsAt: true,
          termsAcceptedAt: true, createdAt: true, paidAt: true,
        },
      },
    },
  });
  if (!c || c.anonymisedAt) throw new UserError("Pelanggan tidak dijumpai");
  const convs = await prisma.conversation.findMany({
    where: { OR: [{ customerId }, { phone: c.phone }] },
    select: { messages: { select: { direction: true, body: true, at: true } } },
  });
  const messages = convs.flatMap((x) => x.messages).sort((a, b) => a.at.getTime() - b.at.getTime());
  const notifications = await prisma.outboundMessage.findMany({
    where: { OR: [{ ticket: { customerId } }, { ticketId: null, toPhone: c.phone }] },
    orderBy: { createdAt: "asc" },
    select: { template: true, status: true, createdAt: true },
  });
  const json = {
    exportedAt: new Date().toISOString(),
    profile: {
      name: c.name, phone: c.phone, email: c.email, address: c.address, source: c.source, sourceOther: c.sourceOther,
      tags: c.tags, createdAt: dt(c.createdAt),
    },
    tickets: c.tickets.map((t) => ({
      ...t, termsAcceptedAt: dt(t.termsAcceptedAt), createdAt: dt(t.createdAt), paidAt: dt(t.paidAt), warrantyEndsAt: dt(t.warrantyEndsAt),
    })),
    consents: c.consents.map((x) => ({ ...x, at: dt(x.at) })),
    messages: messages.map((m) => ({ direction: m.direction, body: m.body, at: dt(m.at) })),
    notifications: notifications.map((m) => ({ template: m.template, status: m.status, at: dt(m.createdAt) })),
    dataRequests: c.dataRequests.map((r) => ({ kind: r.kind, receivedAt: dt(r.receivedAt), completedAt: dt(r.completedAt) })),
  };
  await audit(staffId, "customer.export", customerId);
  return { json, pdf: await renderPdf(json) };
}

interface ExportJson {
  exportedAt: string;
  profile: { name: string; phone: string; email: string | null; address: string | null; source: string; sourceOther: string | null; tags: string[]; createdAt: string | null };
  tickets: { number: string; brand: string; model: string; imei: string | null; problems: string[]; status: string; agreedSen: number | null; paymentSen: number | null; createdAt: string | null }[];
  consents: { kind: string; granted: boolean; noticeVersion: string; source: string; at: string | null }[];
  messages: { direction: string; body: string; at: string | null }[];
  notifications: { template: string; status: string; at: string | null }[];
  dataRequests: { kind: string; receivedAt: string | null; completedAt: string | null }[];
}

function renderPdf(data: object): Promise<Buffer> {
  const j = data as ExportJson;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];
    doc.on("data", (b: Buffer) => chunks.push(b));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const h = (t: string) => doc.moveDown().font("Helvetica-Bold").fontSize(13).text(t).font("Helvetica").fontSize(10);
    doc.font("Helvetica-Bold").fontSize(18).text("Data peribadi pelanggan - BYFIX SDN BHD");
    doc.font("Helvetica").fontSize(10).text(`Dieksport: ${j.exportedAt}`);
    h("Profil");
    const p = j.profile;
    doc.text(`Nama: ${p.name}`).text(`Telefon: ${p.phone}`).text(`E-mel: ${p.email ?? "-"}`).text(`Alamat: ${p.address ?? "-"}`);
    doc.text(`Sumber: ${p.source}${p.sourceOther ? ` (${p.sourceOther})` : ""}`).text(`Tag: ${p.tags.join(", ") || "-"}`).text(`Pelanggan sejak: ${p.createdAt}`);
    h("Tiket");
    if (!j.tickets.length) doc.text("Tiada");
    for (const t of j.tickets) {
      doc.text(`${t.number} | ${t.brand} ${t.model}${t.imei ? ` | IMEI ${t.imei}` : ""} | ${t.status} | ${t.createdAt}`);
      doc.text(`   Masalah: ${t.problems.join(", ")} | Dipersetujui: ${t.agreedSen == null ? "-" : formatRM(t.agreedSen)} | Dibayar: ${t.paymentSen == null ? "-" : formatRM(t.paymentSen)}`);
    }
    h("Persetujuan");
    if (!j.consents.length) doc.text("Tiada");
    for (const c of j.consents) doc.text(`${c.at} | ${c.kind} | ${c.granted ? "setuju" : "tidak/tarik balik"} | notis ${c.noticeVersion} | ${c.source}`);
    h("Mesej");
    if (!j.messages.length) doc.text("Tiada");
    for (const m of j.messages) doc.text(`${m.at} ${m.direction === "IN" ? "[masuk]" : "[keluar]"} ${m.body}`);
    h("Notifikasi dihantar");
    if (!j.notifications.length) doc.text("Tiada");
    for (const m of j.notifications) doc.text(`${m.at} ${m.template} (${m.status})`);
    h("Permintaan data");
    if (!j.dataRequests.length) doc.text("Tiada");
    for (const r of j.dataRequests) doc.text(`${r.kind} | diterima ${r.receivedAt} | selesai ${r.completedAt ?? "-"}`);
    doc.end();
  });
}

const INACTIVE_PAGE = 100;
const INACTIVE_RUN_CAP = 500;

function yearsBefore(now: Date, years: number): Date {
  const d = new Date(now);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d;
}

type Tx = Pick<typeof prisma, "$queryRaw">;

/**
 * Customers eligible for anonymisation: not yet anonymised, created before the cutoff, and with no open check-in draft,
 * no inbound message since the cutoff, no non-terminal ticket, and no ticket, payment, status event, quote or note since the cutoff.
 * `lock` takes a row lock (use inside a transaction); `id` re-checks one customer.
 */
async function eligible(db: Tx, cutoff: Date, o: { id?: string; after?: string; limit: number; lock?: boolean }): Promise<{ id: string; phone: string }[]> {
  return db.$queryRaw<{ id: string; phone: string }[]>(Prisma.sql`
    SELECT cu."id", cu."phone" FROM "Customer" cu
    WHERE cu."anonymisedAt" IS NULL AND cu."createdAt" < ${cutoff}
      ${o.id ? Prisma.sql`AND cu."id" = ${o.id}` : Prisma.empty}
      ${o.after ? Prisma.sql`AND cu."id" > ${o.after}` : Prisma.empty}
      AND NOT EXISTS (
        SELECT 1 FROM "InboxMessage" m JOIN "Conversation" c ON c."id" = m."conversationId"
        WHERE m."direction" = 'IN' AND m."at" >= ${cutoff} AND (c."phone" = cu."phone" OR c."customerId" = cu."id"))
      AND NOT EXISTS (
        SELECT 1 FROM "CheckinDraft" d WHERE d."consumedAt" IS NULL AND d."payload"->>'phone' = cu."phone")
      AND NOT EXISTS (
        SELECT 1 FROM "Ticket" t WHERE t."customerId" = cu."id" AND (
          t."status"::text NOT IN ('SELESAI', 'DIBATALKAN')
          OR t."createdAt" >= ${cutoff} OR t."paidAt" >= ${cutoff}
          OR EXISTS (SELECT 1 FROM "StatusEvent" e WHERE e."ticketId" = t."id" AND e."at" >= ${cutoff})
          OR EXISTS (SELECT 1 FROM "Quote" q WHERE q."ticketId" = t."id" AND q."sentAt" >= ${cutoff})
          OR EXISTS (SELECT 1 FROM "TicketNote" n WHERE n."ticketId" = t."id" AND n."at" >= ${cutoff})))
    ORDER BY cu."id" ASC LIMIT ${o.limit}
    ${o.lock ? Prisma.sql`FOR UPDATE OF cu` : Prisma.empty}`);
}

/**
 * Anonymises customers inactive for 3 years (see `eligible`). Open check-in drafts count as activity.
 * Storage objects are deleted first (best effort; a failure leaves the customer for the next run), then one transaction
 * locks the customer, re-checks eligibility and applies the changes only to the ticket ids collected at the start.
 * Ticket numbers and amounts are kept. Idempotent. Pages through candidates (cap per run). Returns how many were anonymised.
 */
export async function anonymiseInactive(now: Date, storage: Storage = getStorage()): Promise<number> {
  const cutoff = yearsBefore(now, INACTIVE_YEARS);
  let n = 0;
  let seen = 0;
  let failures = 0;
  let after: string | undefined;
  while (seen < INACTIVE_RUN_CAP) {
    const page = await eligible(prisma, cutoff, { after, limit: INACTIVE_PAGE });
    if (page.length === 0) break;
    for (const c of page) {
      seen++;
      after = c.id;
      try {
        if (await anonymiseOne(c.id, c.phone, cutoff, now, storage)) n++;
      } catch (err) {
        failures++;
        console.error(`Anonimkan gagal (${err instanceof Error ? err.name : "Error"})`);
      }
    }
    if (page.length < INACTIVE_PAGE) break;
  }
  if (failures > 0) console.error(`Anonimkan: ${failures} pelanggan gagal dan akan dicuba semula`);
  return n;
}

async function anonymiseOne(id: string, phone: string, cutoff: Date, now: Date, storage: Storage): Promise<boolean> {
  const tickets = await prisma.ticket.findMany({
    where: { customerId: id },
    select: { id: true, signatureKey: true, photos: { select: { storageKey: true } }, quotes: { select: { mediaKeys: true } } },
  });
  const ticketIds = tickets.map((t) => t.id);
  const keys = new Set<string>();
  for (const t of tickets) {
    for (const p of t.photos) keys.add(p.storageKey);
    for (const q of t.quotes) q.mediaKeys.forEach((k) => keys.add(k));
    if (t.signatureKey) keys.add(t.signatureKey);
  }
  const drafts = await prisma.checkinDraft.findMany({ where: { payload: { path: ["phone"], equals: phone } }, select: { payload: true } });
  for (const d of drafts) {
    const k = (d.payload as { signatureKey?: string }).signatureKey;
    if (k) keys.add(k);
  }
  for (const k of keys) await storage.delete(k); // throws -> left for the next run
  const anon = `anon-${id}`;
  return prisma.$transaction(async (tx) => {
    // Lock, then re-check: the customer may have come back while objects were being deleted.
    if ((await eligible(tx, cutoff, { id, limit: 1, lock: true })).length !== 1) return false;
    const current = await tx.ticket.count({ where: { customerId: id, id: { notIn: ticketIds } } });
    if (current > 0) return false;
    await tx.customer.update({
      where: { id },
      data: { name: ANON_NAME, phone: anon, email: null, address: null, sourceOther: null, tags: [], anonymisedAt: now },
    });
    await tx.ticketPhoto.deleteMany({ where: { ticketId: { in: ticketIds } } });
    await tx.quote.updateMany({ where: { ticketId: { in: ticketIds } }, data: { mediaKeys: [] } });
    await tx.ticket.updateMany({ where: { id: { in: ticketIds } }, data: { altPhone: null, altRelation: null, secretSealed: null, howDamaged: null, imei: null } });
    // Approving numbers (primary or alternate) recorded on quotes; staff/auto/withdrawal markers carry no phone.
    await tx.quote.updateMany({
      where: {
        ticketId: { in: ticketIds },
        decidedBy: { not: null },
        NOT: [{ decidedBy: "auto" }, { decidedBy: { startsWith: "staf:" } }, { decidedBy: { startsWith: "tarik:" } }],
      },
      data: { decidedBy: "anon" },
    });
    // Free text written about this customer's tickets (Ruling R19).
    await tx.ticketNote.updateMany({ where: { ticketId: { in: ticketIds } }, data: { body: ANON_BODY } });
    await tx.override.updateMany({ where: { ticketId: { in: ticketIds } }, data: { reason: ANON_BODY } });
    const quoteIds = (await tx.quote.findMany({ where: { ticketId: { in: ticketIds } }, select: { id: true } })).map((q) => q.id);
    const targets = [...ticketIds, ...quoteIds];
    if (targets.length) {
      // Legacy audit rows embedded staff notes after "CODE: "; keep the code, drop the text.
      await tx.$executeRaw`UPDATE "AuditLog" SET "action" = split_part("action", ':', 1) WHERE "targetId" = ANY(${targets}) AND "action" LIKE '%:%'`;
    }
    await tx.otpCode.deleteMany({ where: { phone } });
    // Own tickets' notifications, plus ticketless messages to this number. Other customers' tickets are untouched.
    await tx.outboundMessage.updateMany({
      where: { OR: [{ ticketId: { in: ticketIds } }, { ticketId: null, toPhone: phone }] },
      data: { toPhone: anon, params: [] },
    });
    const convs = await tx.conversation.findMany({ where: { OR: [{ phone }, { customerId: id }] }, select: { id: true } });
    for (const cv of convs) {
      await tx.inboxMessage.updateMany({ where: { conversationId: cv.id }, data: { body: ANON_BODY } });
      await tx.conversation.update({ where: { id: cv.id }, data: { phone: `anon-${cv.id}` } });
    }
    await tx.checkinDraft.deleteMany({ where: { consumedAt: { not: null }, payload: { path: ["phone"], equals: phone } } });
    await tx.auditLog.create({ data: { staffId: "system", action: "customer.anonymise", targetId: id } });
    return true;
  });
}

// ---- Incidents and data requests (OWNER via pdpa.manage; callers enforce permission) ----

export interface IncidentInput {
  discoveredAt: Date;
  description: string;
  affectedCount: number;
  significantHarm: boolean;
}

export async function createIncident(staffId: string, i: IncidentInput): Promise<Incident> {
  const description = i.description.trim();
  if (!description || description.length > 2000) throw new UserError("Penerangan tidak sah");
  if (!Number.isInteger(i.affectedCount) || i.affectedCount < 0) throw new UserError("Bilangan terjejas tidak sah");
  if (Number.isNaN(i.discoveredAt.getTime())) throw new UserError("Tarikh tidak sah");
  const row = await prisma.incident.create({ data: { ...i, description } });
  await audit(staffId, "pdpa.incident", row.id);
  return row;
}

export async function updateIncident(
  staffId: string,
  id: string,
  patch: { significantHarm?: boolean; commissionerNotifiedAt?: Date | null; subjectsNotifiedAt?: Date | null },
): Promise<void> {
  const data: Prisma.IncidentUpdateInput = {};
  if (patch.significantHarm !== undefined) data.significantHarm = patch.significantHarm;
  if (patch.commissionerNotifiedAt !== undefined) data.commissionerNotifiedAt = patch.commissionerNotifiedAt;
  if (patch.subjectsNotifiedAt !== undefined) data.subjectsNotifiedAt = patch.subjectsNotifiedAt;
  const r = await prisma.incident.updateMany({ where: { id }, data });
  if (r.count !== 1) throw new UserError("Insiden tidak dijumpai");
  await audit(staffId, "pdpa.incident", id);
}

export async function createDataRequest(staffId: string, input: { customerId: string; kind: DataRequestKind; receivedAt: Date }) {
  const c = await prisma.customer.findUnique({ where: { id: input.customerId }, select: { id: true } });
  if (!c) throw new UserError("Pelanggan tidak dijumpai");
  if (Number.isNaN(input.receivedAt.getTime())) throw new UserError("Tarikh tidak sah");
  const row = await prisma.dataRequest.create({ data: { ...input, staffId } });
  await audit(staffId, "pdpa.request", row.id);
  return row;
}

export async function completeDataRequest(staffId: string, id: string, at: Date): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const r = await tx.dataRequest.findFirst({ where: { id, completedAt: null } });
    if (!r) throw new UserError("Permintaan tidak dijumpai atau sudah selesai");
    const claimed = await tx.dataRequest.updateMany({ where: { id, completedAt: null }, data: { completedAt: at } });
    if (claimed.count !== 1) throw new UserError("Permintaan tidak dijumpai atau sudah selesai");
    // Completing a withdrawal must actually stop marketing.
    if (r.kind === "WITHDRAW_MARKETING") await recordConsent(r.customerId, "MARKETING", false, "STAFF", { db: tx });
  });
  await audit(staffId, "pdpa.request", id);
}

/** Customers (not anonymised) whose latest MARKETING consent is granted vs everyone else. */
export async function consentStats(): Promise<{ granted: number; notGranted: number }> {
  const [{ granted, total }] = await prisma.$queryRaw<{ granted: bigint; total: bigint }[]>`
    SELECT
      COUNT(*) FILTER (WHERE (
        SELECT c."granted" FROM "Consent" c WHERE c."customerId" = cu."id" AND c."kind" = 'MARKETING'
        ORDER BY c."at" DESC, c."id" DESC LIMIT 1
      ) IS TRUE) AS granted,
      COUNT(*) AS total
    FROM "Customer" cu WHERE cu."anonymisedAt" IS NULL`;
  return { granted: Number(granted), notGranted: Number(total) - Number(granted) };
}
