import { prisma } from "./db";
import { isValidImei } from "@/domain/imei";
import { allowGlobal } from "./public-limiter";
import { audit } from "./audit";
import { UserError } from "./errors";
import { warningsFor, WARNING_CODES, type Warning, type WarningCode } from "@/domain/warnings";

export type WarningAck = { code: WarningCode; staffId: string; at: string };

const CLOSED = ["SELESAI", "DIBATALKAN"] as const;

/** Other owners as last-4-digit hints only (max 3). */
/** Masked phones of other customers who registered this IMEI. */
export async function imeiOtherOwnerPhones(imei: string | null | undefined, ownerCustomerId: string | null): Promise<string[]> {
  if (!imei) return [];
  const rows = await prisma.ticket.findMany({
    where: { imei, ...(ownerCustomerId ? { customerId: { not: ownerCustomerId } } : {}) },
    select: { customer: { select: { phone: true } } },
  });
  return [...new Set(rows.map((r) => `••••${r.customer.phone.slice(-4)}`))].slice(0, 3);
}

/**
 * Claims are not modelled yet (no claim flag or claim ticket type in the schema), so this is always 0.
 * Kept as the single place to extend when Peringkat 2 adds claims.
 */
export async function claimCountOnDevice(_imei: string | null | undefined): Promise<number> {
  void _imei;
  return 0;
}

/** Counter confirmation page: draft data plus the (optionally typed) IMEI. */
export async function draftWarnings(
  d: { phone: string; wasWet: boolean | null },
  imei?: string | null,
): Promise<Warning[]> {
  const customer = await prisma.customer.findUnique({ where: { phone: d.phone } });
  const active = customer
    ? await prisma.ticket.findMany({ where: { customerId: customer.id, status: { notIn: [...CLOSED] } }, select: { number: true } })
    : [];
  return warningsFor({
    customerTags: customer?.tags ?? [],
    claimCountOnDevice: await claimCountOnDevice(imei),
    wasWet: d.wasWet,
    imeiOtherOwnerPhones: await imeiOtherOwnerPhones(imei, customer?.id ?? null),
    activeTicketNumbers: active.map((t) => t.number),
  });
}

/** Ticket detail page. */
export async function ticketWarnings(ticketId: string): Promise<{ warnings: Warning[]; acked: WarningAck[] }> {
  const t = await prisma.ticket.findUniqueOrThrow({ where: { id: ticketId }, include: { customer: true } });
  const active = await prisma.ticket.findMany({
    where: { customerId: t.customerId, id: { not: t.id }, status: { notIn: [...CLOSED] } },
    select: { number: true },
  });
  const warnings = warningsFor({
    customerTags: t.customer.tags,
    claimCountOnDevice: await claimCountOnDevice(t.imei),
    wasWet: t.wasWet,
    imeiOtherOwnerPhones: await imeiOtherOwnerPhones(t.imei, t.customerId),
    activeTicketNumbers: active.map((x) => x.number),
  });
  return { warnings, acked: parseAck(t.warningsAck) };
}

export function parseAck(v: unknown): WarningAck[] {
  return Array.isArray(v) ? (v as WarningAck[]).filter((a) => a && typeof a.code === "string") : [];
}

export function buildAck(codes: string[] | undefined, staffId: string, at = new Date()): WarningAck[] {
  const valid = [...new Set(codes ?? [])].filter((c): c is WarningCode => (WARNING_CODES as readonly string[]).includes(c));
  return valid.map((code) => ({ code, staffId, at: at.toISOString() }));
}

/** "Faham" on the ticket page: atomic jsonb append, once per code. Never blocks anything. */
export async function acknowledgeWarning(ticketId: string, code: string, staffId: string): Promise<void> {
  if (!(WARNING_CODES as readonly string[]).includes(code)) return;
  const entry = JSON.stringify({ code, staffId, at: new Date().toISOString() });
  await prisma.$executeRaw`
    UPDATE "Ticket" SET "warningsAck" = "warningsAck" || ${entry}::jsonb
    WHERE id = ${ticketId}
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements("warningsAck") e WHERE e->>'code' = ${code})`;
}

const IMEI_LIMIT = 30;
const IMEI_WINDOW_MS = 10 * 60_000;

/** Counter IMEI lookup: validated, draft-bound, rate-limited and audited (it reveals other owners' phone hints). */
export async function lookupDraftWarnings(staffId: string, draftId: string, imei: string): Promise<Warning[]> {
  const clean = imei.trim();
  if (!isValidImei(clean)) throw new UserError("IMEI tidak sah");
  const row = await prisma.checkinDraft.findUnique({ where: { id: draftId } });
  if (!row || row.consumedAt) throw new UserError("Draf tidak dijumpai");
  if (!allowGlobal(`imei:${staffId}`, IMEI_LIMIT, IMEI_WINDOW_MS)) throw new UserError("Terlalu banyak carian, cuba sebentar lagi");
  await audit(staffId, "imei.lookup", draftId);
  const p = row.payload as unknown as { phone: string; wasWet: boolean | null };
  return draftWarnings({ phone: p.phone, wasWet: p.wasWet ?? null }, clean);
}
