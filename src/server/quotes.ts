import { randomBytes } from "node:crypto";
import type { Prisma, Quote, QuoteDecision, Ticket } from "@prisma/client";
import { prisma } from "./db";
import { audit } from "./audit";
import { emit, vaultKey } from "./tickets";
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
export class QuoteError extends Error {
  readonly isQuoteError = true;
}
export const GENERIC_ERROR = "Ralat, sila cuba lagi";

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
  if (keys.some((k) => !AFTER_KEY.test(k) || k.includes(".."))) throw new Error("Kunci gambar tidak sah");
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
  if (items.length === 0) throw new Error("Tambah sekurang-kurangnya satu kerosakan");
  if (items.some((i) => !i.label || !Number.isInteger(i.priceSen) || i.priceSen < 0)) {
    throw new Error("Butiran kerosakan atau harga tidak sah");
  }
  if (input.mediaKeys.some((k) => !QUOTE_KEY.test(k) || k.includes(".."))) throw new Error("Kunci gambar tidak sah");

  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket) throw new Error("Tiket tidak dijumpai");
  if (!QUOTE_STATUSES.includes(ticket.status)) {
    throw new Error("Kerosakan tambahan hanya boleh ditambah semasa Diagnosis, Sedang baiki atau Tunggu part");
  }

  let options: GradeOption[] = [];
  if (input.gradeOptionIds?.length) {
    const found = await prisma.priceItem.findMany({
      where: { id: { in: input.gradeOptionIds }, brand: ticket.brand, model: ticket.model, active: true },
    });
    if (found.length !== new Set(input.gradeOptionIds).size) throw new Error("Pilihan gred tidak sah untuk peranti ini");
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
  const needsCustomer = options.length > 0 || quoteNeedsCustomer(extraSen, ticket.autoApproveLimitSen);
  const now = new Date();

  const data: Prisma.QuoteUncheckedCreateInput = {
    ticketId,
    token: randomBytes(24).toString("base64url"),
    items,
    extraSen,
    mediaKeys: input.mediaKeys,
    baseSen: ticket.agreedSen,
    gradeOptions: options.length ? (options as unknown as Prisma.InputJsonValue) : undefined,
    autoApproved: !needsCustomer,
    decidedAt: needsCustomer ? undefined : now,
    decidedBy: needsCustomer ? undefined : "auto",
  };

  if (!needsCustomer) return prisma.quote.create({ data });

  if (!nextStatuses(ticket.status).includes("MENUNGGU_KELULUSAN")) throw new Error("Perubahan status tidak dibenarkan");
  const quote = await prisma.$transaction(async (tx) => {
    const q = await tx.quote.create({ data });
    const { count } = await tx.ticket.updateMany({
      where: { id: ticketId, version: ticket.version },
      data: { status: "MENUNGGU_KELULUSAN", version: { increment: 1 }, extraRefused: false },
    });
    if (count !== 1) throw new Error("Tiket telah dikemas kini, muat semula");
    await tx.statusEvent.create({ data: { ticketId, from: ticket.status, to: "MENUNGGU_KELULUSAN", staffId } });
    return q;
  });
  await emit(ticketId, { kind: "STATUS", to: "MENUNGGU_KELULUSAN" });
  await emit(ticketId, { kind: "QUOTE_SENT" });
  return quote;
}

export async function addNote(ticketId: string, staffId: string, body: string) {
  const text = body.trim();
  if (!text) throw new Error("Nota tidak boleh kosong");
  if (text.length > 2000) throw new Error("Nota terlalu panjang");
  return prisma.ticketNote.create({ data: { ticketId, staffId, body: text } });
}

export async function addAfterPhotos(ticketId: string, keys: string[]): Promise<void> {
  assertAfterKeys(keys);
  if (keys.length === 0) throw new Error("Tiada gambar untuk disimpan");
  await prisma.ticketPhoto.createMany({ data: keys.map((storageKey) => ({ ticketId, phase: "AFTER" as const, storageKey })) });
}

export async function revealPassword(ticketId: string, staffId: string): Promise<DeviceSecret> {
  const [staff, ticket] = await Promise.all([
    prisma.staff.findUnique({ where: { id: staffId } }),
    prisma.ticket.findUnique({ where: { id: ticketId } }),
  ]);
  if (!staff || !staff.active || !ticket) throw new Error("Tiket tidak dijumpai");
  if (!canViewPassword({ id: staff.id, roles: staff.roles as Role[] }, ticket) || !ticket.secretSealed) {
    throw new Error("Anda tidak dibenarkan melihat password ini");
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

export async function ticketCharge(t: Ticket) {
  return finalChargeSen({
    agreedSen: t.agreedSen,
    approvedExtrasSen: await approvedExtrasSen(t.id),
    repairProceeded: t.status === "SIAP_DIAMBIL",
    isReturning: t.isReturning,
    depositSen: t.depositSen,
  });
}

export async function recordPayment(
  ticketId: string,
  staffId: string,
  input: { method: PaymentMethod; amountSen: number; testedInFrontOfCustomer: boolean },
  now = new Date(),
): Promise<Ticket> {
  if (!METHODS.includes(input.method)) throw new Error("Kaedah bayaran tidak sah");
  const t = await prisma.ticket.findUnique({ where: { id: ticketId } });
  if (!t) throw new Error("Tiket tidak dijumpai");
  if (t.status !== "SIAP_DIAMBIL" && t.status !== "TIDAK_DAPAT_DIBAIKI") {
    throw new Error("Bayaran hanya boleh direkod apabila tiket Siap diambil");
  }
  if (t.paymentSen !== null) throw new Error("Bayaran sudah direkod");
  const repairProceeded = t.status === "SIAP_DIAMBIL";
  const charge = await ticketCharge(t);
  if (!Number.isInteger(input.amountSen) || input.amountSen !== charge.balanceSen) {
    throw new Error(`Jumlah bayaran mesti sama dengan baki ${formatRM(charge.balanceSen)}`);
  }
  if (!t.needsPassword && !input.testedInFrontOfCustomer) throw new Error("Uji fon di depan pelanggan dahulu");

  let warrantyEnds: Date | null = null;
  if (repairProceeded) {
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
  const { count } = await prisma.ticket.updateMany({
    where: { id: ticketId, paymentSen: null, status: t.status },
    data: {
      paymentSen: input.amountSen,
      paymentMethod: input.method,
      paidAt: now,
      warrantyEndsAt: warrantyEnds,
      version: { increment: 1 },
    },
  });
  if (count !== 1) throw new Error("Tiket telah dikemas kini, muat semula");
  await audit(staffId, "PAYMENT_RECORDED", ticketId);
  return prisma.ticket.findUniqueOrThrow({ where: { id: ticketId } });
}

// ---- customer side ---------------------------------------------------------------------

export async function decideQuote(
  token: string,
  decision: QuoteDecision,
  byPhone: string,
  chosenOptionId?: string | null,
  now = new Date(),
): Promise<{ changed: boolean; quote: Quote }> {
  const q = await prisma.quote.findUnique({ where: { token } });
  if (!q) throw new QuoteError("Pautan tidak sah");

  if (decision === "NAK_BERCAKAP") {
    // Atomic false -> true flip: only the winner alerts staff; repeats are no-ops.
    const { count } = await prisma.quote.updateMany({
      where: { id: q.id, decision: null, wantsCall: false },
      data: { wantsCall: true, wantsCallAt: now },
    });
    return { changed: count === 1, quote: await prisma.quote.findUniqueOrThrow({ where: { id: q.id } }) };
  }

  const options = (q.gradeOptions as GradeOption[] | null) ?? [];
  let chosen: GradeOption | undefined;
  if (decision === "SETUJU" && options.length > 0) {
    chosen = options.find((o) => o.id === chosenOptionId);
    if (!chosen) throw new QuoteError("Sila pilih satu pilihan dahulu");
  }

  const result = await prisma.$transaction(async (tx) => {
    const { count } = await tx.quote.updateMany({
      where: { id: q.id, decision: null },
      data: {
        decision,
        decidedBy: byPhone,
        decidedAt: now,
        ...(chosen && {
          extraSen: chosen.priceSen,
          chosenOptionId: chosen.id,
          chosenGrade: chosen.grade ?? chosen.repairType,
          chosenWarrantyMonths: chosen.warrantyMonths,
        }),
      },
    });
    const quote = await tx.quote.findUniqueOrThrow({ where: { id: q.id } });
    if (count !== 1) return { changed: false, quote, event: null as TicketStatus | null };

    const t = await tx.ticket.findUniqueOrThrow({ where: { id: q.ticketId } });
    const stillPending = await tx.quote.count({ where: { ticketId: t.id, decision: null, autoApproved: false } });
    let event: TicketStatus | null = null;
    const data: Prisma.TicketUpdateManyMutationInput = {};
    if (chosen) data.warrantyMonths = chosen.warrantyMonths;

    if (t.status === "MENUNGGU_KELULUSAN" && stillPending === 0) {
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
      });
      if (!res.ok) {
        // Never strand the ticket: fall back to Diagnosis so the technician decides.
        to = "DIAGNOSIS";
      }
      data.status = to;
      data.version = { increment: 1 };
      await tx.statusEvent.create({ data: { ticketId: t.id, from: t.status, to, staffId: CUSTOMER } });
      event = to;
    }
    if (Object.keys(data).length) await tx.ticket.update({ where: { id: t.id }, data });
    return { changed: true, quote, event };
  });

  if (result.event) await emit(q.ticketId, { kind: "STATUS", to: result.event });
  return { changed: result.changed, quote: result.quote };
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
  };
}
