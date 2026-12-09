import { randomBytes } from "node:crypto";
import { Prisma, type Source, type Ticket } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";
import { findOrCreateCustomer, isReturningCustomer } from "./customers";
import { normalizePhone } from "@/domain/phone";
import { yymm as yymmOf } from "@/domain/ticket-number";
import { checkTransition, type TicketStatus } from "@/domain/status";
import { QC_CHECKLIST_ITEMS, validateQcItems, qcComplete } from "@/domain/qc";
import { sealSecret, type DeviceSecret } from "@/domain/password-vault";
import type { NotifyEvent } from "@/domain/notify-policy";
import { consumeOverride } from "./overrides";
import { buildAck } from "./warnings";

export interface CreateTicketInput {
  // customer
  phone: string;
  name: string;
  email?: string;
  address?: string;
  source?: Source;
  sourceOther?: string;
  // device
  brand: string;
  model: string;
  imei?: string;
  problems: string[];
  howDamaged?: string;
  wasWet?: boolean;
  altPhone?: string;
  altRelation?: string;
  autoApproveLimitSen?: number;
  secret?: DeviceSecret;
  // commercial
  agreedSen?: number;
  priceItemId?: string;
  depositSen?: number;
  depositMethod?: string;
  warrantyMonths: number;
  assignedTechId?: string;
  etaDone: Date;
  checklist: Prisma.InputJsonValue;
  termsAcceptedAt: Date;
  signatureKey: string;
  beforePhotoKeys: string[];
  /** Single-use override of the BEFORE_PHOTOS guard (manager/owner). */
  overrideId?: string;
  /** Warning codes the counter staff acknowledged ("Faham"). */
  warningCodes?: string[];
}

type TicketEventHandler = (ticketId: string, e: NotifyEvent) => void | Promise<void>;
// undefined = default (WhatsApp notifications); null = explicitly none (tests).
let eventHandler: TicketEventHandler | null | undefined;

const defaultHandler: TicketEventHandler = async (ticketId, e) => {
  // Lazy import: notifications depends on quotes, which depends on this module.
  const { notifyTicketEvent } = await import("./notifications");
  await notifyTicketEvent(ticketId, e);
};

/** Overrides the notification hook. Pass null to disable, undefined to restore the default. */
export function setTicketEventHandler(fn: TicketEventHandler | null | undefined): void {
  eventHandler = fn;
}

export async function emit(ticketId: string, e: NotifyEvent): Promise<void> {
  const handler = eventHandler === undefined ? defaultHandler : eventHandler;
  if (!handler) return;
  try {
    await handler(ticketId, e);
  } catch (err) {
    console.error("onTicketEvent failed", err);
  }
}

export function vaultKey(): Buffer {
  const k = process.env.VAULT_KEY;
  if (!k) throw new Error("VAULT_KEY belum ditetapkan");
  return Buffer.from(k, "base64");
}

export async function getTicket(id: string): Promise<Ticket> {
  return prisma.ticket.findUniqueOrThrow({ where: { id } });
}

export async function createTicket(input: CreateTicketInput, staffId: string): Promise<Ticket> {
  const beforeKeys = input.beforePhotoKeys.filter(Boolean);
  if (beforeKeys.length < 3 && !input.overrideId) throw new UserError("Ambil 3 gambar SEBELUM dahulu");
  if (beforeKeys.length < 1) throw new UserError("Sekurang-kurangnya 1 gambar diperlukan");
  const altPhone = input.altPhone ? normalizePhone(input.altPhone) : null;
  if (input.altPhone && !altPhone) throw new UserError("Nombor telefon alternatif tidak sah");
  const secretSealed = input.secret ? sealSecret(input.secret, vaultKey()) : null;
  const now = new Date();

  // Outside the transaction: a unique-violation race on phone would abort a tx.
  const { customer } = await findOrCreateCustomer(input);
  const ticket = await prisma.$transaction(async (tx) => {
    const isReturning = await isReturningCustomer(customer.id, tx);

    // Atomic per-month counter: the row lock serialises concurrent creators.
    const yymm = yymmOf(now);
    const rows = await tx.$queryRaw<{ last: number }[]>`
      INSERT INTO "TicketCounter" (yymm, last) VALUES (${yymm}, 1)
      ON CONFLICT (yymm) DO UPDATE SET last = "TicketCounter".last + 1
      RETURNING last`;
    const number = `R-${yymm}-${String(rows[0].last).padStart(4, "0")}`;

    const t = await tx.ticket.create({
      data: {
        number,
        statusToken: randomBytes(24).toString("base64url"),
        customerId: customer.id,
        brand: input.brand,
        model: input.model,
        imei: input.imei,
        problems: input.problems,
        howDamaged: input.howDamaged,
        wasWet: input.wasWet,
        altPhone,
        altRelation: input.altRelation,
        autoApproveLimitSen: input.autoApproveLimitSen,
        needsPassword: input.secret !== undefined,
        secretSealed,
        agreedSen: input.agreedSen,
        priceItemId: input.priceItemId,
        depositSen: input.depositSen ?? 0,
        depositMethod: input.depositMethod,
        warrantyMonths: input.warrantyMonths,
        assignedTechId: input.assignedTechId,
        counterStaffId: staffId,
        etaDone: input.etaDone,
        checklist: input.checklist,
        termsAcceptedAt: input.termsAcceptedAt,
        signatureKey: input.signatureKey,
        isReturning,
        warningsAck: buildAck(input.warningCodes, staffId, now),
      },
    });
    if (beforeKeys.length < 3 && input.overrideId) await consumeOverride(tx, input.overrideId, "BEFORE_PHOTOS", t.id, staffId);
    await tx.ticketPhoto.createMany({
      data: beforeKeys.map((storageKey) => ({ ticketId: t.id, phase: "BEFORE" as const, storageKey })),
    });
    return t;
  });

  await emit(ticket.id, { kind: "STATUS", to: "DITERIMA" });
  return ticket;
}

const STALE = "Tiket telah dikemas kini, muat semula";
export const USE_QUOTE = "Gunakan Kerosakan tambahan untuk hantar sebut harga";

type Tx = Prisma.TransactionClient;

/**
 * Applies one status change inside the caller's transaction: guards, version bump, StatusEvent and
 * side effects (password deletion). The caller emits the notification after commit.
 */
export async function changeStatusTx(
  tx: Tx,
  ticketId: string,
  to: TicketStatus,
  staffId: string,
  expectedVersion: number,
  extra?: { partsEta?: Date; overrideId?: string },
): Promise<Ticket> {
  const t = await tx.ticket.findUnique({ where: { id: ticketId } });
  if (!t) throw new UserError("Tiket tidak dijumpai");
  if (t.version !== expectedVersion) throw new UserError(STALE);
  // Only createQuote enters Menunggu kelulusan: it creates the quote and sends the approval link.
  if (to === "MENUNGGU_KELULUSAN") throw new UserError(USE_QUOTE);

  const [beforePhotos, afterPhotos, pendingQuotes] = await Promise.all([
    tx.ticketPhoto.count({ where: { ticketId, phase: "BEFORE" } }),
    tx.ticketPhoto.count({ where: { ticketId, phase: "AFTER" } }),
    tx.quote.count({ where: { ticketId, decision: null, autoApproved: false } }),
  ]);
  const partsEta = (to === "TUNGGU_PART" ? extra?.partsEta : undefined) ?? t.partsEta;
  const res = checkTransition(t.status, to, {
    beforePhotos,
    afterPhotos,
    partsEta,
    paymentRecorded: t.paymentSen !== null,
    pendingQuote: pendingQuotes > 0,
    qcComplete: qcComplete(t.qcChecklist),
  });
  if (!res.ok) {
    // Only the AFTER photo guard on QC -> SIAP_DIAMBIL can be overridden; legality is never relaxed.
    const relaxed =
      extra?.overrideId && to === "SIAP_DIAMBIL" && afterPhotos < 3
        ? checkTransition(t.status, to, { beforePhotos, afterPhotos: 3, partsEta, paymentRecorded: t.paymentSen !== null, pendingQuote: pendingQuotes > 0, qcComplete: qcComplete(t.qcChecklist) })
        : null;
    if (!relaxed?.ok) throw new UserError(relaxed && !relaxed.ok ? relaxed.reason : res.reason);
    if (afterPhotos < 1) throw new UserError("Sekurang-kurangnya 1 gambar diperlukan");
    await consumeOverride(tx, extra!.overrideId!, "AFTER_PHOTOS", ticketId, staffId);
  }

  const data: Prisma.TicketUpdateManyMutationInput = { status: to, version: { increment: 1 } };
  // "Customer refused the extra" only matters while the technician decides in DIAGNOSIS.
  if (to !== "DIAGNOSIS") data.extraRefused = false;
  if (to === "TUNGGU_PART" && extra?.partsEta) data.partsEta = extra.partsEta;
  if (to === "SELESAI" || to === "DIBATALKAN") data.secretSealed = null;
  // Sent back from QC for more work: the post-repair test must be done again.
  if (to === "SEDANG_BAIKI" && t.qcChecklist !== null) data.qcChecklist = Prisma.DbNull;
  const { count } = await tx.ticket.updateMany({ where: { id: ticketId, version: expectedVersion }, data });
  if (count !== 1) throw new UserError(STALE);
  await tx.statusEvent.create({ data: { ticketId, from: t.status, to, staffId } });
  return tx.ticket.findUniqueOrThrow({ where: { id: ticketId } });
}

export async function changeStatus(
  ticketId: string,
  to: TicketStatus,
  staffId: string,
  expectedVersion: number,
  extra?: { partsEta?: Date; overrideId?: string },
): Promise<Ticket> {
  const updated = await prisma.$transaction((tx) => changeStatusTx(tx, ticketId, to, staffId, expectedVersion, extra));
  await emit(ticketId, { kind: "STATUS", to });
  return updated;
}

/** Matches normalized phone, IMEI (exact) or ticket number (case-insensitive substring). */
export async function searchTickets(q: string): Promise<Ticket[]> {
  const term = q.trim();
  if (!term) return [];
  const phone = normalizePhone(term);
  const or: Prisma.TicketWhereInput[] = [
    { imei: term },
    { number: { contains: term, mode: "insensitive" } },
  ];
  if (phone) or.push({ customer: { phone } }, { altPhone: phone });
  return prisma.ticket.findMany({ where: { OR: or }, orderBy: { createdAt: "desc" }, take: 50 });
}

/** Technician saves the post-repair test checklist while the ticket is in QC. */
export async function saveQcChecklist(ticketId: string, staffId: string, items: Record<string, string>): Promise<Ticket> {
  const err = validateQcItems(items ?? {});
  if (err) throw new UserError(err);
  const clean = Object.fromEntries(QC_CHECKLIST_ITEMS.map((k) => [k, items[k]]));
  const { count } = await prisma.ticket.updateMany({
    where: { id: ticketId, status: "QC" },
    data: { qcChecklist: { items: clean, staffId, at: new Date().toISOString() } },
  });
  if (count !== 1) throw new UserError("Semakan selepas repair hanya boleh disimpan semasa QC");
  return prisma.ticket.findUniqueOrThrow({ where: { id: ticketId } });
}
