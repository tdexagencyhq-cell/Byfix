import { randomBytes } from "node:crypto";
import type { Prisma, Quote, QuoteDecision, Ticket } from "@prisma/client";
import { prisma } from "./db";
import { UserError, GENERIC_ERROR } from "./errors";
import { audit } from "./audit";
import { changeStatusTx, emit, vaultKey } from "./tickets";
import { hmac, hmacEquals } from "./hmac";
import { getStorage } from "./storage";
import { openSecret, type DeviceSecret } from "@/domain/password-vault";
import { canViewPassword } from "@/domain/permissions";
import { quoteNeedsCustomer } from "@/domain/approval";
import { finalChargeSen } from "@/domain/fees";
import { checkTransition, nextStatuses, type TicketStatus } from "@/domain/status";
import { pickWarrantyMonths, warrantyEndsAt } from "@/domain/warranty";
import { formatRM } from "@/domain/money";
import type { Role } from "@/domain/permissions";

/** Messages that are safe to show a customer. Anything else is logged and hidden. */
export class QuoteError extends UserError {
  readonly isQuoteError = true;
}
export { GENERIC_ERROR };
const INACTIVE = "Sebut harga ini tidak lagi aktif";
const MAX_KEYS = 10;

export interface GradeOption {
  id: string;
  repairType: string;
  grade: string | null;
  priceSen: number;
  warrantyMonths: number;
}

export interface QuoteItem {
  label: string;
  priceSen: number;
}

const QUOTE_KEY = /^quote\/[A-Za-z0-9_./-]+$/;
const AFTER_KEY = /^after\/[A-Za-z0-9_./-]+$/;
const CUSTOMER = "pelanggan";

export function assertAfterKeys(keys: string[]): void {
  if (keys.some((k) => !AFTER_KEY.test(k) || k.includes(".."))) throw new UserError("Kunci gambar tidak sah");
}

/** Keys must be unique, capped, and not already attached to any ticket photo or quote. */
async function assertFreshKeys(keys: string[]): Promise<void> {
  if (new Set(keys).size !== keys.length) throw new UserError("Gambar berulang");
  if (keys.length > MAX_KEYS) throw new UserError(`Maksimum ${MAX_KEYS} gambar`);
  if (keys.length === 0) return;
  const [photo, quote] = await Promise.all([
    prisma.ticketPhoto.findFirst({ where: { storageKey: { in: keys } }, select: { id: true } }),
    prisma.quote.findFirst({ where: { mediaKeys: { hasSome: keys } }, select: { id: true } }),
  ]);
  if (photo || quote) throw new UserError("Gambar sudah digunakan pada tiket lain");
}

// ---- signed ?n= param ------------------------------------------------------------------

function secret(): string {
  return process.env.SESSION_SECRET ?? "";
}

/** `phone.sig`: binds the recipient phone to this quote token so it cannot be swapped. */
export function signQuotePhone(token: string, phone: string): string {
  return `${phone}.${hmac(`quote-n\n${token}\n${phone}`, secret())}`;
}

/** Returns the phone when the signature is valid for this token, else null. */
export function verifyQuotePhone(token: string, signed: string | null | undefined): string | null {
  if (!signed) return null;
  const i = signed.lastIndexOf(".");
  if (i <= 0) return null;
  const phone = signed.slice(0, i);
  if (!/^\d{8,15}$/.test(phone)) return null;
  return hmacEquals(`quote-n\n${token}\n${phone}`, signed.slice(i + 1), secret()) ? phone : null;
}

export function quotePath(token: string, phone?: string | null): string {
  return phone ? `/q/${token}?n=${encodeURIComponent(signQuotePhone(token, phone))}` : `/q/${token}`;
}

// ---- staff side ------------------------------------------------------------------------

const QUOTE_STATUSES: readonly TicketStatus[] = ["DIAGNOSIS", "SEDANG_BAIKI", "TUNGGU_PART"];

export async function createQuote(
  ticketId: string,
  staffId: string,
  input: { items: QuoteItem[]; mediaKeys: string[]; gradeOptionIds?: string[] },
): Promise<Quote> {
  const items = input.items.map((i) => ({ label: i.label.trim(), priceSen: i.priceSen }));
  if (items.length === 0) throw new UserError("Tambah sekurang-kurangnya satu kerosakan");
  if (items.some((i) => !i.label || !Number.isInteger(i.priceSen) || i.priceSen < 0)) {
    throw new UserError("Butiran kerosakan atau harga tidak sah");
  }
  if (input.mediaKeys.some((k) => !QUOTE_KEY.test(k) || k.includes(".."))) throw new UserError("Kunci gambar tidak sah");

  await assertFreshKeys(input.mediaKeys);
  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket) throw new UserError("Tiket tidak dijumpai");
  if (!QUOTE_STATUSES.includes(ticket.status)) {
    throw new UserError("Kerosakan tambahan hanya boleh ditambah semasa Diagnosis, Sedang baiki atau Tunggu part");
  }

  let options: GradeOption[] = [];
  if (input.gradeOptionIds?.length) {
    const found = await prisma.priceItem.findMany({
      where: { id: { in: input.gradeOptionIds }, brand: ticket.brand, model: ticket.model, active: true },
    });
    if (found.length !== new Set(input.gradeOptionIds).size) throw new UserError("Pilihan gred tidak sah untuk peranti ini");
    // Cost is deliberately not copied: the snapshot is shown to the customer.
    options = found.map((p) => ({
      id: p.id,
      repairType: p.repairType,
      grade: p.grade,
      priceSen: p.priceSen,
      warrantyMonths: p.warrantyMonths,
    }));
  }

  const itemsTotal = items.reduce((a, i) => a + i.priceSen, 0);
  // With grade options the chosen option's price replaces the item total; ask on the dearest option.
  const extraSen = options.length ? Math.max(...options.map((o) => o.priceSen)) : itemsTotal;
  const now = new Date();

  const data: Prisma.QuoteUncheckedCreateInput = {
    ticketId,
    token: randomBytes(24).toString("base64url"),
    items,
    extraSen,
    mediaKeys: input.mediaKeys,
    baseSen: ticket.agreedSen,
    gradeOptions: options.length ? (options as unknown as Prisma.InputJsonValue) : undefined,
  };

  const result = await prisma.$transaction(async (tx) => {
    // Row lock: concurrent extras on one ticket are counted against the limit one at a time.
    await tx.$queryRaw`SELECT id FROM "Ticket" WHERE id = ${ticketId} FOR UPDATE`;
    const cur = await tx.ticket.findUniqueOrThrow({ where: { id: ticketId } });
    if (cur.version !== ticket.version) throw new UserError("Tiket telah dikemas kini, muat semula");
    const agg = await tx.quote.aggregate({
      where: { ticketId, OR: [{ autoApproved: true }, { decision: "SETUJU" }] },
      _sum: { extraSen: true },
    });
    const already = agg._sum.extraSen ?? 0;
    const needsCustomer = options.length > 0 || quoteNeedsCustomer(extraSen, cur.autoApproveLimitSen, already);
    if (!needsCustomer) {
      const q = await tx.quote.create({ data: { ...data, autoApproved: true, decidedAt: now, decidedBy: "auto" } });
      return { q, needsCustomer };
    }
    if (!nextStatuses(cur.status).includes("MENUNGGU_KELULUSAN")) throw new UserError("Perubahan status tidak dibenarkan");
    const q = await tx.quote.create({ data });
    const { count } = await tx.ticket.updateMany({
      where: { id: ticketId, version: cur.version },
      data: { status: "MENUNGGU_KELULUSAN", version: { increment: 1 }, extraRefused: false },
    });
    if (count !== 1) throw new UserError("Tiket telah dikemas kini, muat semula");
    await tx.statusEvent.create({ data: { ticketId, from: cur.status, to: "MENUNGGU_KELULUSAN", staffId } });
    return { q, needsCustomer };
  });
  if (!result.needsCustomer) {
    // Within the customer's limit: not asked, but always told (spec 7.4.2).
    await emit(ticketId, { kind: "QUOTE_AUTO_APPROVED", quoteId: result.q.id });
    return result.q;
  }
  await emit(ticketId, { kind: "STATUS", to: "MENUNGGU_KELULUSAN" });
  await emit(ticketId, { kind: "QUOTE_SENT" });
  return result.q;
}

export async function addNote(ticketId: string, staffId: string, body: string) {
  const text = body.trim();
  if (!text) throw new UserError("Nota tidak boleh kosong");
  if (text.length > 2000) throw new UserError("Nota terlalu panjang");
  return prisma.ticketNote.create({ data: { ticketId, staffId, body: text } });
}

export async function addAfterPhotos(ticketId: string, keys: string[]): Promise<void> {
  assertAfterKeys(keys);
  if (keys.length === 0) throw new UserError("Tiada gambar untuk disimpan");
  const t = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { status: true } });
  if (!t) throw new UserError("Tiket tidak dijumpai");
  if (!["SEDANG_BAIKI", "QC", "SIAP_DIAMBIL"].includes(t.status)) {
    throw new UserError("Gambar SELEPAS hanya boleh disimpan semasa Sedang baiki, QC atau Siap diambil");
  }
  await assertFreshKeys(keys);
  await prisma.ticketPhoto.createMany({ data: keys.map((storageKey) => ({ ticketId, phase: "AFTER" as const, storageKey })) });
}

export async function revealPassword(ticketId: string, staffId: string): Promise<DeviceSecret> {
  const [staff, ticket] = await Promise.all([
    prisma.staff.findUnique({ where: { id: staffId } }),
    prisma.ticket.findUnique({ where: { id: ticketId } }),
  ]);
  if (!staff || !staff.active || !ticket) throw new UserError("Tiket tidak dijumpai");
  if (!canViewPassword({ id: staff.id, roles: staff.roles as Role[] }, ticket) || !ticket.secretSealed) {
    throw new UserError("Anda tidak dibenarkan melihat password ini");
  }
  const secretValue = openSecret(ticket.secretSealed, vaultKey());
  await prisma.passwordAccess.create({ data: { ticketId, staffId } });
  await audit(staffId, "PASSWORD_REVEAL", ticketId);
  return secretValue;
}

export type PaymentMethod = "TUNAI" | "KAD" | "QR" | "TRANSFER";
const METHODS: readonly PaymentMethod[] = ["TUNAI", "KAD", "QR", "TRANSFER"];

/** Sum of extras that count toward the bill: auto-approved, or approved by the customer. */
export async function approvedExtrasSen(ticketId: string): Promise<number> {
  const agg = await prisma.quote.aggregate({
    where: { ticketId, OR: [{ autoApproved: true }, { decision: "SETUJU" }] },
    _sum: { extraSen: true },
  });
  return agg._sum.extraSen ?? 0;
}

const IN_REPAIR: readonly TicketStatus[] = ["SEDANG_BAIKI", "QC", "SIAP_DIAMBIL"];

/**
 * Whether the repair went ahead (diagnosis fee waived). Derived from history for closed tickets:
 * SELESAI counts only when the ticket passed Siap diambil (TIDAK_DAPAT_DIBAIKI -> SELESAI never does).
 */
export async function repairProceeded(t: Pick<Ticket, "id" | "status">): Promise<boolean> {
  if (IN_REPAIR.includes(t.status)) return true;
  if (t.status !== "SELESAI") return false;
  return (await prisma.statusEvent.count({ where: { ticketId: t.id, to: "SIAP_DIAMBIL" } })) > 0;
}

export async function ticketCharge(t: Ticket) {
  return finalChargeSen({
    agreedSen: t.agreedSen,
    approvedExtrasSen: await approvedExtrasSen(t.id),
    repairProceeded: await repairProceeded(t),
    isReturning: t.isReturning,
    depositSen: t.depositSen,
  });
}

/**
 * Records the final payment and closes the ticket (SIAP_DIAMBIL or TIDAK_DAPAT_DIBAIKI -> SELESAI) in one
 * transaction, so whoever takes the money (counter included) also triggers byfix_selesai and the password deletion.
 */
export async function recordPayment(
  ticketId: string,
  staffId: string,
  input: { method: PaymentMethod; amountSen: number; testedInFrontOfCustomer: boolean },
  now = new Date(),
): Promise<Ticket> {
  if (!METHODS.includes(input.method)) throw new UserError("Kaedah bayaran tidak sah");
  const t = await prisma.ticket.findUnique({ where: { id: ticketId } });
  if (!t) throw new UserError("Tiket tidak dijumpai");
  if (t.status !== "SIAP_DIAMBIL" && t.status !== "TIDAK_DAPAT_DIBAIKI") {
    throw new UserError("Bayaran hanya boleh direkod apabila tiket Siap diambil");
  }
  if (t.paymentSen !== null) throw new UserError("Bayaran sudah direkod");
  const proceeded = t.status === "SIAP_DIAMBIL";
  const charge = await ticketCharge(t);
  if (!Number.isInteger(input.amountSen) || input.amountSen !== charge.balanceSen) {
    throw new UserError(`Jumlah bayaran mesti sama dengan baki ${formatRM(charge.balanceSen)}`);
  }
  if (!t.needsPassword && !input.testedInFrontOfCustomer) throw new UserError("Uji fon di depan pelanggan dahulu");

  let warrantyEnds: Date | null = null;
  if (proceeded) {
    const [chosen, item] = await Promise.all([
      prisma.quote.findFirst({
        where: { ticketId, decision: "SETUJU", chosenWarrantyMonths: { not: null } },
        orderBy: { decidedAt: "desc" },
      }),
      t.priceItemId ? prisma.priceItem.findUnique({ where: { id: t.priceItemId } }) : null,
    ]);
    const months = pickWarrantyMonths({
      chosenGradeMonths: chosen?.chosenWarrantyMonths,
      priceItemMonths: item?.warrantyMonths,
      ticketMonths: t.warrantyMonths,
    });
    warrantyEnds = warrantyEndsAt(now, months);
  }
  const closed = await prisma.$transaction(async (tx) => {
    const { count } = await tx.ticket.updateMany({
      where: { id: ticketId, paymentSen: null, status: t.status },
      data: {
        paymentSen: input.amountSen,
        paymentMethod: input.method,
        paidAt: now,
        warrantyEndsAt: warrantyEnds,
        version: { increment: 1 },
      },
    });
    if (count !== 1) throw new UserError("Tiket telah dikemas kini, muat semula");
    await tx.auditLog.create({ data: { staffId, action: "PAYMENT_RECORDED", targetId: ticketId } });
    const paid = await tx.ticket.findUniqueOrThrow({ where: { id: ticketId }, select: { version: true } });
    return changeStatusTx(tx, ticketId, "SELESAI", staffId, paid.version);
  });
  await emit(ticketId, { kind: "STATUS", to: "SELESAI" });
  return closed;
}

// ---- customer side ---------------------------------------------------------------------

type Decider = { by: string; actorId: string };

/** Shared by the customer path and the staff-on-behalf path. Runs under a ticket row lock. */
async function decideCore(
  q: Quote,
  decision: "SETUJU" | "TOLAK",
  who: Decider,
  chosenOptionId: string | null | undefined,
  now: Date,
): Promise<{ changed: boolean; quote: Quote }> {
  const options = (q.gradeOptions as GradeOption[] | null) ?? [];
  let chosen: GradeOption | undefined;
  if (decision === "SETUJU" && options.length > 0) {
    chosen = options.find((o) => o.id === chosenOptionId);
    if (!chosen) throw new QuoteError("Sila pilih satu pilihan dahulu");
  }

  const result = await prisma.$transaction(async (tx) => {
    // Serialises concurrent decisions on the same ticket (e.g. two pending quotes).
    await tx.$queryRaw`SELECT id FROM "Ticket" WHERE id = ${q.ticketId} FOR UPDATE`;
    const cur = await tx.quote.findUniqueOrThrow({ where: { id: q.id } });
    if (cur.decision !== null) return { changed: false, quote: cur, event: null as TicketStatus | null };
    const t = await tx.ticket.findUniqueOrThrow({ where: { id: q.ticketId } });
    if (cur.autoApproved || t.status !== "MENUNGGU_KELULUSAN") throw new QuoteError(INACTIVE);

    const claimed = await tx.quote.updateMany({
      where: { id: q.id, decision: null },
      data: {
        decision,
        decidedBy: who.by,
        decidedAt: now,
        ...(chosen && {
          extraSen: chosen.priceSen,
          chosenOptionId: chosen.id,
          chosenGrade: chosen.grade ?? chosen.repairType,
          chosenWarrantyMonths: chosen.warrantyMonths,
        }),
      },
    });
    // Lost to a withdrawal/decision committed in between: nothing changes.
    if (claimed.count !== 1) return { changed: false, quote: await tx.quote.findUniqueOrThrow({ where: { id: q.id } }), event: null as TicketStatus | null };
    const stillPending = await tx.quote.count({ where: { ticketId: t.id, decision: null, autoApproved: false } });
    let event: TicketStatus | null = null;
    const data: Prisma.TicketUpdateManyMutationInput = {};
    if (chosen) data.warrantyMonths = chosen.warrantyMonths;

    if (stillPending === 0) {
      let to: TicketStatus;
      if (decision === "SETUJU") {
        // A staff-preset, still-future parts ETA sends the ticket to Tunggu part.
        to = t.partsEta && t.partsEta.getTime() > now.getTime() ? "TUNGGU_PART" : "SEDANG_BAIKI";
      } else {
        to = "DIAGNOSIS";
        data.extraRefused = true;
      }
      const before = await tx.ticketPhoto.count({ where: { ticketId: t.id, phase: "BEFORE" } });
      const res = checkTransition(t.status, to, {
        beforePhotos: before,
        afterPhotos: 0,
        partsEta: t.partsEta,
        paymentRecorded: false,
        pendingQuote: false,
        qcComplete: false, // decisions never move a ticket to SIAP_DIAMBIL
      });
      if (!res.ok) {
        // Never strand the ticket: fall back to Diagnosis so the technician decides.
        to = "DIAGNOSIS";
      }
      data.status = to;
      data.version = { increment: 1 };
      await tx.statusEvent.create({ data: { ticketId: t.id, from: t.status, to, staffId: who.actorId } });
      event = to;
    }
    if (Object.keys(data).length) {
      const { count } = await tx.ticket.updateMany({ where: { id: t.id, version: t.version, status: t.status }, data });
      if (count !== 1) throw new QuoteError("Tiket sedang dikemas kini, sila cuba lagi"); // rolls back the decision
    }
    return { changed: true, quote: await tx.quote.findUniqueOrThrow({ where: { id: q.id } }), event };
  });

  if (result.event) await emit(q.ticketId, { kind: "STATUS", to: result.event });
  return { changed: result.changed, quote: result.quote };
}

export const TYPED_MISMATCH = "Nombor tidak sepadan dengan tiket ini";

/** A typed (unsigned) number must be the ticket's primary or alternate number, already normalized. */
async function typedPhoneMatches(ticketId: string, phone: string): Promise<boolean> {
  if (!phone) return false;
  const t = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { altPhone: true, customer: { select: { phone: true } } } });
  return !!t && (t.customer.phone === phone || t.altPhone === phone);
}

export async function decideQuote(
  token: string,
  decision: QuoteDecision,
  byPhone: string,
  chosenOptionId?: string | null,
  now = new Date(),
  opts: { typed?: boolean } = {},
): Promise<{ changed: boolean; quote: Quote }> {
  const q = await prisma.quote.findUnique({ where: { token } });
  if (!q) throw new QuoteError("Pautan tidak sah");
  if (opts.typed && decision !== "NAK_BERCAKAP" && !(await typedPhoneMatches(q.ticketId, byPhone))) {
    throw new QuoteError(TYPED_MISMATCH);
  }

  if (decision === "NAK_BERCAKAP") {
    if (q.decision !== null) return { changed: false, quote: q };
    const t = await prisma.ticket.findUniqueOrThrow({ where: { id: q.ticketId }, select: { status: true } });
    if (q.autoApproved || t.status !== "MENUNGGU_KELULUSAN") throw new QuoteError(INACTIVE);
    // Atomic false -> true flip: only the winner alerts staff; repeats are no-ops.
    const { count } = await prisma.quote.updateMany({
      where: { id: q.id, decision: null, wantsCall: false },
      data: { wantsCall: true, wantsCallAt: now },
    });
    return { changed: count === 1, quote: await prisma.quote.findUniqueOrThrow({ where: { id: q.id } }) };
  }
  return decideCore(q, decision, { by: byPhone, actorId: CUSTOMER }, chosenOptionId, now);
}

/** Staff records the customer's phone decision. The note is required and audited. */
export async function staffDecideQuote(
  quoteId: string,
  staffId: string,
  decision: "SETUJU" | "TOLAK",
  note: string,
  chosenOptionId?: string | null,
  now = new Date(),
): Promise<{ changed: boolean; quote: Quote }> {
  const text = note.trim();
  if (!text) throw new UserError("Nota diperlukan, contoh: dipersetujui melalui panggilan");
  if (decision !== "SETUJU" && decision !== "TOLAK") throw new UserError("Keputusan tidak sah");
  const q = await prisma.quote.findUnique({ where: { id: quoteId } });
  if (!q) throw new UserError("Sebut harga tidak dijumpai");
  let r;
  try {
    r = await decideCore(q, decision, { by: `staf:${staffId}`, actorId: staffId }, chosenOptionId, now);
  } catch (e) {
    if (e instanceof QuoteError) throw new UserError(e.message);
    throw e;
  }
  if (!r.changed) throw new UserError("Sebut harga ini sudah diputuskan");
  await prisma.ticketNote.create({ data: { ticketId: q.ticketId, staffId, body: `Keputusan ${decision} direkod oleh staf bagi pihak pelanggan: ${text}` } });
  // Fixed action code: the note text lives in the TicketNote (scrubbed on anonymisation), never in the audit row.
  await audit(staffId, `QUOTE_STAFF_${decision}`, q.id);
  return r;
}

/** Staff withdraws a pending quote (recorded as a TOLAK by `tarik:<staff>`; nothing is billed). */
export async function withdrawQuote(quoteId: string, staffId: string, note: string, now = new Date()): Promise<void> {
  const text = note.trim();
  if (!text) throw new UserError("Nota diperlukan");
  const q = await prisma.quote.findUnique({ where: { id: quoteId } });
  if (!q) throw new UserError("Sebut harga tidak dijumpai");
  await prisma.$transaction(async (tx) => {
    // Same ticket row lock as decideCore: a withdrawal and a customer decision are serialised, first one wins.
    await tx.$queryRaw`SELECT id FROM "Ticket" WHERE id = ${q.ticketId} FOR UPDATE`;
    const { count } = await tx.quote.updateMany({
      where: { id: quoteId, decision: null, autoApproved: false },
      data: { decision: "TOLAK", decidedBy: `tarik:${staffId}`, decidedAt: now },
    });
    if (count !== 1) throw new UserError("Sebut harga ini sudah diputuskan");
  });
  await prisma.ticketNote.create({ data: { ticketId: q.ticketId, staffId, body: `Sebut harga ditarik balik: ${text}` } });
  await audit(staffId, "QUOTE_WITHDRAWN", quoteId);
}

export interface PublicQuoteView {
  token: string;
  ticketNumber: string;
  device: string;
  items: QuoteItem[];
  mediaUrls: string[];
  baseSen: number | null;
  extraSen: number;
  options: GradeOption[];
  chosenOptionId: string | null;
  decision: QuoteDecision | null;
  decidedBy: string | null;
  decidedAt: Date | null;
  wantsCall: boolean;
  /** False when the quote can no longer be decided (withdrawn, auto-approved or the ticket moved on). */
  active: boolean;
}

/** Customer-safe projection: no cost, margin, staff or customer-identifying data beyond the device. */
export async function publicQuoteView(token: string): Promise<PublicQuoteView | null> {
  const q = await prisma.quote.findUnique({ where: { token }, include: { ticket: true } });
  if (!q) return null;
  const storage = getStorage();
  return {
    token: q.token,
    ticketNumber: q.ticket.number,
    device: `${q.ticket.brand} ${q.ticket.model}`,
    items: q.items as unknown as QuoteItem[],
    mediaUrls: await Promise.all(q.mediaKeys.map((k) => storage.signedUrl(k, 3600))),
    baseSen: q.baseSen,
    extraSen: q.extraSen,
    options: (q.gradeOptions as GradeOption[] | null) ?? [],
    chosenOptionId: q.chosenOptionId,
    decision: q.decision,
    decidedBy: q.decidedBy,
    decidedAt: q.decidedAt,
    wantsCall: q.wantsCall,
    active: !q.autoApproved && q.ticket.status === "MENUNGGU_KELULUSAN",
  };
}
