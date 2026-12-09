import type { OutboundMessage, Prisma, Quote } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";
import { REVIEW_URL_MISSING } from "./config";
import { getWhatsAppClient } from "./whatsapp/client";
import { buildParams, type TemplateName } from "./whatsapp/templates";
import { approvedExtrasSen, quotePath, ticketCharge } from "./quotes";
import { recipients, shouldNotify, type NotifyEvent } from "@/domain/notify-policy";
import { formatRM } from "@/domain/money";
import { maskPhone } from "@/domain/phone";

const dateFmt = new Intl.DateTimeFormat("ms-MY", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });

function baseUrl(): string {
  return (process.env.PUBLIC_BASE_URL ?? "").replace(/\/+$/, "");
}

/** Public status-page link for a ticket's token. */
export function statusLink(statusToken: string): string {
  return `${baseUrl()}/t/${statusToken}`;
}

/** Never logs the error text or params: they may carry phone numbers, links or codes. */
function logFailure(template: string, phone: string, err: unknown): void {
  console.error(`WhatsApp gagal: ${template} -> ${maskPhone(phone)} (${err instanceof Error ? err.name : "Error"})`);
}

function errorText(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).slice(0, 500) || "Ralat tidak diketahui";
}

/** Pending, customer-facing quote that a kelulusan message should point to. */
export function latestPendingQuote(ticketId: string): Promise<Quote | null> {
  return prisma.quote.findFirst({
    where: { ticketId, decision: null, autoApproved: false },
    orderBy: { sentAt: "desc" },
  });
}

/** Meta rejects params with newlines/tabs or long runs of spaces. */
function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").trim().slice(0, 200) || "-";
}

type Plan = { template: TemplateName; params: (phone: string) => string[] };

async function plan(ticketId: string, e: NotifyEvent): Promise<Plan | null> {
  const t = await prisma.ticket.findUnique({ where: { id: ticketId } });
  if (!t) return null;
  const device = `${t.brand} ${t.model}`;
  const linkStatus = `${baseUrl()}/t/${t.statusToken}`;
  const kelulusan = (q: Quote) => (phone: string) => `${baseUrl()}${quotePath(q.token, phone)}`;

  switch (e.kind) {
    case "STATUS":
      switch (e.to) {
        case "DITERIMA": {
          const c = await prisma.customer.findUniqueOrThrow({ where: { id: t.customerId } });
          return { template: "byfix_diterima", params: () => buildParams("byfix_diterima", { nama: c.name, no_tiket: t.number, model: device, anggaran_siap: dateFmt.format(t.etaDone), link_status: linkStatus }) };
        }
        case "TUNGGU_PART":
          return { template: "byfix_tunggu_part", params: () => buildParams("byfix_tunggu_part", { no_tiket: t.number, tarikh_anggaran: t.partsEta ? dateFmt.format(t.partsEta) : "-", link_status: linkStatus }) };
        case "SIAP_DIAMBIL": {
          const charge = await ticketCharge(t);
          return { template: "byfix_siap", params: () => buildParams("byfix_siap", { no_tiket: t.number, model: device, baki: formatRM(charge.balanceSen), link_status: linkStatus }) };
        }
        case "TIDAK_DAPAT_DIBAIKI": {
          const charge = await ticketCharge(t);
          return { template: "byfix_tidak_dapat", params: () => buildParams("byfix_tidak_dapat", { no_tiket: t.number, model: device, caj: formatRM(charge.totalSen), link_status: linkStatus }) };
        }
        case "SELESAI": {
          const total = (t.paymentSen ?? 0) + t.depositSen;
          return {
            template: "byfix_selesai",
            params: () => buildParams("byfix_selesai", {
              no_tiket: t.number,
              jumlah: formatRM(total),
              waranti_hingga: t.warrantyEndsAt ? dateFmt.format(t.warrantyEndsAt) : "-",
              link_status: linkStatus,
              link_review: (process.env.GOOGLE_REVIEW_URL ?? "").trim(),
            }),
          };
        }
        // MENUNGGU_KELULUSAN is sent once, by QUOTE_SENT, which carries the quote link.
        default:
          return null;
      }
    case "QUOTE_SENT": {
      const q = await latestPendingQuote(ticketId);
      if (!q) return null;
      const link = kelulusan(q);
      const harga = formatRM((q.baseSen ?? t.agreedSen ?? 0) + q.extraSen);
      return { template: "byfix_kelulusan", params: (p) => buildParams("byfix_kelulusan", { no_tiket: t.number, model: device, harga_baru: harga, link_kelulusan: link(p) }) };
    }
    case "QUOTE_REMINDER": {
      const q = await latestPendingQuote(ticketId);
      if (!q) return null;
      const link = kelulusan(q);
      return { template: "byfix_kelulusan_ingat", params: (p) => buildParams("byfix_kelulusan_ingat", { no_tiket: t.number, link_kelulusan: link(p) }) };
    }
    case "QUOTE_AUTO_APPROVED": {
      const q = await prisma.quote.findFirst({ where: { id: e.quoteId, ticketId, autoApproved: true } });
      if (!q) return null;
      const perkara = oneLine((q.items as { label: string }[]).map((i) => i.label).join(", "));
      const jumlah = formatRM((t.agreedSen ?? 0) + (await approvedExtrasSen(ticketId)));
      return {
        template: "byfix_tambahan_auto",
        params: () => buildParams("byfix_tambahan_auto", { no_tiket: t.number, perkara, harga: formatRM(q.extraSen), jumlah_baru: jumlah, link_status: linkStatus }),
      };
    }
    case "PARTS_LATE":
      return { template: "byfix_part_lewat", params: () => buildParams("byfix_part_lewat", { no_tiket: t.number, link_status: linkStatus }) };
  }
}

/** Writes the outcome only while the row is still QUEUED, so a swept (FAILED) row is never silently overwritten. */
async function settle(id: string, data: Prisma.OutboundMessageUpdateManyMutationInput): Promise<OutboundMessage> {
  await prisma.outboundMessage.updateMany({ where: { id, status: "QUEUED" }, data });
  return prisma.outboundMessage.findUniqueOrThrow({ where: { id } });
}

/** byfix_selesai needs the review link (Meta rejects an empty param): taken from the env at send time, so a resend after the fix works. */
function withReviewUrl(msg: OutboundMessage): string[] | null {
  const params = [...(msg.params as string[])];
  if (msg.template !== "byfix_selesai" || params[4]) return params;
  const url = (process.env.GOOGLE_REVIEW_URL ?? "").trim();
  if (!url) return null;
  params[4] = url;
  return params;
}

async function deliver(msg: OutboundMessage): Promise<OutboundMessage> {
  const params = withReviewUrl(msg);
  if (!params) {
    // Config error, not a Meta failure: never sent; shows as a failed message on the ticket for resend once fixed.
    console.error(`WhatsApp tidak dihantar: ${msg.template} (${REVIEW_URL_MISSING})`);
    return settle(msg.id, { status: "FAILED", error: REVIEW_URL_MISSING });
  }
  try {
    const r = await getWhatsAppClient().sendTemplate(msg.toPhone, msg.template, "ms", params);
    return await settle(msg.id, { status: "SENT", error: null, waMessageId: r.id, params: params as Prisma.InputJsonValue });
  } catch (err) {
    logFailure(msg.template, msg.toPhone, err);
    return settle(msg.id, { status: "FAILED", error: errorText(err) });
  }
}

/**
 * Sends the WhatsApp message for a ticket event to the primary and alternate number.
 * `opts.onlyPhone` restricts delivery to that one number. Call only after the status change has committed. Never throws for send failures:
 * they are saved as FAILED and can be retried with resendMessage.
 */
export async function notifyTicketEvent(ticketId: string, e: NotifyEvent, opts: { onlyPhone?: string } = {}): Promise<OutboundMessage[]> {
  if (!shouldNotify(e)) return [];
  const p = await plan(ticketId, e);
  if (!p) return [];
  const t = await prisma.ticket.findUniqueOrThrow({ where: { id: ticketId }, include: { customer: { select: { phone: true } } } });
  const out: OutboundMessage[] = [];
  const all = recipients({ primaryPhone: t.customer.phone, altPhone: t.altPhone });
  // onlyPhone narrows delivery to one of the ticket's own numbers (e.g. the inbox conversation's phone).
  for (const phone of opts.onlyPhone ? all.filter((x) => x === opts.onlyPhone) : all) {
    const queued = await prisma.outboundMessage.create({
      data: { ticketId, toPhone: phone, template: p.template, params: p.params(phone) as Prisma.InputJsonValue, status: "QUEUED" },
    });
    out.push(await deliver(queued));
  }
  return out;
}

/** Retries a FAILED message with the same template and params. */
export async function resendMessage(id: string): Promise<OutboundMessage> {
  const { count } = await prisma.outboundMessage.updateMany({ where: { id, status: "FAILED" }, data: { status: "QUEUED", queuedAt: new Date() } });
  if (count !== 1) throw new UserError("Hanya mesej yang gagal boleh dihantar semula");
  return deliver(await prisma.outboundMessage.findUniqueOrThrow({ where: { id } }));
}

/** For Task 16's job runner: parts ETA has passed. */
export const notifyPartsLate = (ticketId: string) => notifyTicketEvent(ticketId, { kind: "PARTS_LATE" });
/** For Task 16's job runner: quote undecided 24h+ (see needsReminder). */
/**
 * Reminds the latest pending quote once. remindedAt is claimed BEFORE sending (so overlapping runs
 * cannot double-send) and stays set even if every send fails: staff see FAILED rows and resend by hand.
 */
export async function notifyQuoteReminder(ticketId: string): Promise<OutboundMessage[]> {
  const q = await latestPendingQuote(ticketId);
  if (!q || q.remindedAt) return [];
  const claim = await prisma.quote.updateMany({ where: { id: q.id, remindedAt: null }, data: { remindedAt: new Date() } });
  if (claim.count !== 1) return [];
  return notifyTicketEvent(ticketId, { kind: "QUOTE_REMINDER" });
}
