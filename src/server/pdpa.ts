import PDFDocument from "pdfkit";
import type { DataRequestKind, Incident, Prisma } from "@prisma/client";
import { prisma } from "./db";
import { audit } from "./audit";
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
  if (!c) throw new UserError("Pelanggan tidak dijumpai");
  const conv = await prisma.conversation.findFirst({
    where: { OR: [{ customerId }, { phone: c.phone }] },
    select: { messages: { orderBy: { at: "asc" }, select: { direction: true, body: true, at: true } } },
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
    messages: (conv?.messages ?? []).map((m) => ({ direction: m.direction, body: m.body, at: dt(m.at) })),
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
    doc.end();
  });
}

const INACTIVE_BATCH = 100;

function yearsBefore(now: Date, years: number): Date {
  const d = new Date(now);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d;
}

/**
 * Anonymises customers inactive for 3 years (latest of: customer created, ticket created/paid, status event,
 * quote sent, ticket note, inbound message). Skips customers with any non-terminal ticket. Photo objects are deleted
 * best effort: if any deletion fails the customer is left untouched for the next run. Ticket numbers and amounts are kept.
 * Idempotent. Returns how many customers were anonymised.
 */
export async function anonymiseInactive(now: Date, storage: Storage = getStorage()): Promise<number> {
  const cutoff = yearsBefore(now, INACTIVE_YEARS);
  const candidates = await prisma.customer.findMany({
    where: {
      anonymisedAt: null,
      createdAt: { lt: cutoff },
      tickets: {
        none: {
          OR: [
            { status: { notIn: ["SELESAI", "DIBATALKAN"] } },
            { createdAt: { gte: cutoff } },
            { paidAt: { gte: cutoff } },
            { events: { some: { at: { gte: cutoff } } } },
            { quotes: { some: { sentAt: { gte: cutoff } } } },
            { notes: { some: { at: { gte: cutoff } } } },
          ],
        },
      },
    },
    select: { id: true, phone: true },
    orderBy: { createdAt: "asc" },
    take: INACTIVE_BATCH,
  });
  let n = 0;
  for (const c of candidates) {
    const recent = await prisma.inboxMessage.count({
      where: { direction: "IN", at: { gte: cutoff }, conversation: { OR: [{ phone: c.phone }, { customerId: c.id }] } },
    });
    if (recent > 0) continue;
    try {
      if (await anonymiseOne(c.id, c.phone, now, storage)) n++;
    } catch (err) {
      console.error(`Anonimkan gagal (${err instanceof Error ? err.name : "Error"})`);
    }
  }
  return n;
}

async function anonymiseOne(id: string, phone: string, now: Date, storage: Storage): Promise<boolean> {
  const tickets = await prisma.ticket.findMany({
    where: { customerId: id },
    select: { id: true, signatureKey: true, photos: { select: { id: true, storageKey: true } }, quotes: { select: { mediaKeys: true } } },
  });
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
  const tag = ANON_BODY;
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.customer.updateMany({
      where: { id, anonymisedAt: null },
      data: { name: ANON_NAME, phone: anon, email: null, address: null, sourceOther: null, tags: [], anonymisedAt: now },
    });
    if (claimed.count !== 1) return;
    await tx.ticketPhoto.deleteMany({ where: { ticket: { customerId: id } } });
    await tx.quote.updateMany({ where: { ticket: { customerId: id } }, data: { mediaKeys: [] } });
    await tx.ticket.updateMany({ where: { customerId: id }, data: { altPhone: null, altRelation: null, secretSealed: null, howDamaged: null } });
    await tx.outboundMessage.updateMany({ where: { OR: [{ toPhone: phone }, { ticket: { customerId: id } }] }, data: { toPhone: anon, params: [] } });
    const convs = await tx.conversation.findMany({ where: { OR: [{ phone }, { customerId: id }] }, select: { id: true } });
    const convIds = convs.map((x) => x.id);
    await tx.inboxMessage.updateMany({ where: { conversationId: { in: convIds } }, data: { body: tag } });
    // phone is unique per conversation: only the one that carried the real number is renamed.
    await tx.conversation.updateMany({ where: { phone }, data: { phone: anon } });
    await tx.checkinDraft.deleteMany({ where: { payload: { path: ["phone"], equals: phone } } });
    await tx.auditLog.create({ data: { staffId: "system", action: "customer.anonymise", targetId: id } });
  });
  return true;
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
  const r = await prisma.dataRequest.updateMany({ where: { id, completedAt: null }, data: { completedAt: at } });
  if (r.count !== 1) throw new UserError("Permintaan tidak dijumpai atau sudah selesai");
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
