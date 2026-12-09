import { Prisma, type Conversation, type InboxMessage, type MessageStatus } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";
import { activeTicketsForPhone } from "./customers";
import { notifyTicketEvent, statusLink } from "./notifications";
import { getWhatsAppClient } from "./whatsapp/client";
import { hasMarketingConsent, recordConsent } from "./consent";
import { DEFAULT_HOURS, isShopOpen } from "@/domain/business-hours";
import { maskPhone, normalizePhone } from "@/domain/phone";
import { STATUS_LABEL } from "@/domain/status";

export const AUTO_REPLY_TEXT = "Terima kasih kerana menghubungi Byfix. Kedai kini tutup dan kami akan membalas pada waktu operasi.";
export const STOP_KEYWORDS = ["STOP", "BERHENTI", "UNSUBSCRIBE"] as const;
export const STOP_REPLY_TEXT = "Anda telah berhenti melanggan mesej promosi Byfix. Notifikasi status repair tetap dihantar.";
export const AUTO_REPLY_TEMPLATE = "auto_reply_tutup";
export const AUTO_REPLY_GAP_MS = 12 * 3600e3;
export const REPLY_WINDOW_MS = 24 * 3600e3;
export const MAX_REPLY_LENGTH = 4096;

/** "Belum diambil": nobody assigned (opening a chat clears unread, so unread is not part of it). Shared by the inbox filter and the dashboard count. */
export const UNCLAIMED_WHERE = { assignedStaffId: null } satisfies Prisma.ConversationWhereInput;

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** Finds or creates the conversation for a normalized phone, linking the customer by phone. */
async function upsertConversation(phone: string): Promise<Conversation> {
  const customer = await prisma.customer.findUnique({ where: { phone }, select: { id: true } });
  try {
    const c = await prisma.conversation.upsert({
      where: { phone },
      create: { phone, customerId: customer?.id ?? null },
      update: {},
    });
    if (customer && !c.customerId) return prisma.conversation.update({ where: { id: c.id }, data: { customerId: customer.id } });
    return c;
  } catch (e) {
    // Two first messages racing to create the same row: the loser just reads it.
    if (isUniqueViolation(e)) return prisma.conversation.findUniqueOrThrow({ where: { phone } });
    throw e;
  }
}

/** For the ticket drawer's WhatsApp action: opens (creating if needed) the conversation for a phone. */
export async function ensureConversation(rawPhone: string): Promise<Conversation> {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new UserError("Nombor telefon tidak sah");
  return upsertConversation(phone);
}

async function autoReplyBody(phone: string): Promise<string> {
  const tickets = await activeTicketsForPhone(phone);
  const lines = tickets.map((t) => `Status ${t.number}: ${STATUS_LABEL[t.status]} — ${statusLink(t.statusToken)}`);
  return [AUTO_REPLY_TEXT, ...lines].join("\n");
}

/** Sends the closed-hours reply. The caller already won the DB guard. Never throws. Returns whether it was sent. */
async function sendAutoReply(conv: Conversation, at: Date): Promise<boolean> {
  const out = await prisma.outboundMessage.create({
    data: { toPhone: conv.phone, template: AUTO_REPLY_TEMPLATE, params: [], status: "QUEUED" },
  });
  let sentId: string | null = null;
  try {
    const body = await autoReplyBody(conv.phone);
    sentId = (await getWhatsAppClient().sendText(conv.phone, body)).id;
    const r = { id: sentId };
    await prisma.$transaction([
      prisma.outboundMessage.update({ where: { id: out.id }, data: { status: "SENT", waMessageId: r.id } }),
      prisma.inboxMessage.create({ data: { conversationId: conv.id, direction: "OUT", body, waMessageId: r.id, at: new Date() } }),
      prisma.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: new Date() } }),
    ]);
    return true;
  } catch (err) {
    console.error(`Auto-balas gagal -> ${maskPhone(conv.phone)} (${err instanceof Error ? err.name : "Error"})`);
    const error = (err instanceof Error ? err.message : String(err)).slice(0, 500) || "Ralat tidak diketahui";
    await prisma.outboundMessage.update({ where: { id: out.id }, data: { status: "FAILED", error } }).catch(() => undefined);
    // Release the guard only if nothing was sent (a DB failure after a successful send must not cause a second reply).
    if (sentId === null) {
      await prisma.conversation.updateMany({ where: { id: conv.id, lastAutoReplyAt: at }, data: { lastAutoReplyAt: null } }).catch(() => undefined);
    }
    return false;
  }
}

/** Withdraws marketing consent for the customer matched by phone and confirms once (not again on a Meta retry). */
async function handleStop(conv: Conversation, phone: string, duplicate: boolean): Promise<void> {
  const customer = await prisma.customer.findUnique({ where: { phone }, select: { id: true } });
  if (customer && (!duplicate || (await hasMarketingConsent(customer.id)))) {
    await recordConsent(customer.id, "MARKETING", false, "WHATSAPP_STOP");
  }
  if (duplicate) return;
  try {
    const sent = await getWhatsAppClient().sendText(phone, STOP_REPLY_TEXT);
    await prisma.$transaction([
      prisma.inboxMessage.create({ data: { conversationId: conv.id, direction: "OUT", body: STOP_REPLY_TEXT, waMessageId: sent.id, at: new Date() } }),
      prisma.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: new Date() } }),
    ]);
  } catch (err) {
    console.error(`Balasan STOP gagal -> ${maskPhone(phone)} (${err instanceof Error ? err.name : "Error"})`);
  }
}

/**
 * Stores an inbound message and, when the shop is closed, sends the auto-reply at most once per 12h per phone.
 * `waMessageId` makes it idempotent: Meta retries must not duplicate the message or double-count unread.
 */
export async function handleInbound(
  phone: string,
  body: string,
  at: Date,
  waMessageId?: string,
): Promise<{ autoReplied: boolean; duplicate?: boolean }> {
  const normalized = normalizePhone(phone);
  if (!normalized) throw new UserError("Nombor telefon tidak sah");
  const conv = await upsertConversation(normalized);

  let duplicate = false;
  try {
    await prisma.$transaction([
      prisma.inboxMessage.create({ data: { conversationId: conv.id, direction: "IN", body, waMessageId: waMessageId ?? null, at } }),
      prisma.conversation.update({
        where: { id: conv.id },
        data: { unread: { increment: 1 }, lastMessageAt: new Date() },
      }),
    ]);
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    // A retry of a partly processed delivery: the steps below are idempotent, so finish them.
    duplicate = true;
  }
  // lastInboundAt only moves forward (callbacks can arrive out of order).
  await prisma.conversation.updateMany({
    where: { id: conv.id, OR: [{ lastInboundAt: null }, { lastInboundAt: { lt: at } }] },
    data: { lastInboundAt: at },
  });

  // Marketing opt-out. Service (ticket status) notifications are unaffected: they never consult marketing consent.
  if ((STOP_KEYWORDS as readonly string[]).includes(body.trim().toUpperCase())) {
    await handleStop(conv, normalized, duplicate);
    return { autoReplied: false, ...(duplicate && { duplicate }) };
  }

  if (isShopOpen(at, DEFAULT_HOURS)) return { autoReplied: false, ...(duplicate && { duplicate }) };

  // Atomic guard: only one concurrent caller can move lastAutoReplyAt.
  const claimed = await prisma.conversation.updateMany({
    where: {
      id: conv.id,
      OR: [{ lastAutoReplyAt: null }, { lastAutoReplyAt: { lt: new Date(at.getTime() - AUTO_REPLY_GAP_MS) } }],
    },
    data: { lastAutoReplyAt: at },
  });
  if (claimed.count !== 1) return { autoReplied: false, ...(duplicate && { duplicate }) };
  return { autoReplied: await sendAutoReply(conv, at), ...(duplicate && { duplicate }) };
}

/** Assigns the conversation. Fails if someone else has it, unless `force` (caller must check manager/owner). */
export async function assignConversation(id: string, staffId: string, opts: { force?: boolean } = {}): Promise<void> {
  const where: Prisma.ConversationWhereInput = opts.force
    ? { id }
    : { id, OR: [{ assignedStaffId: null }, { assignedStaffId: staffId }] };
  const { count } = await prisma.conversation.updateMany({ where, data: { assignedStaffId: staffId } });
  if (count === 1) return;
  const c = await prisma.conversation.findUnique({ where: { id }, select: { assignedStaffId: true } });
  if (!c) throw new UserError("Perbualan tidak dijumpai");
  const other = c.assignedStaffId ? await prisma.staff.findUnique({ where: { id: c.assignedStaffId }, select: { name: true } }) : null;
  throw new UserError(`Sedang dijawab oleh ${other?.name ?? "staf lain"}`);
}

export async function releaseConversation(id: string, staffId: string, opts: { force?: boolean } = {}): Promise<void> {
  await prisma.conversation.updateMany({
    where: opts.force ? { id } : { id, assignedStaffId: staffId },
    data: { assignedStaffId: null },
  });
}

/** Free-text reply, only within 24h of the customer's last message. */
export async function replyInConversation(id: string, staffId: string, body: string, opts: { force?: boolean } = {}): Promise<InboxMessage> {
  const text = body.trim();
  if (!text) throw new UserError("Mesej kosong");
  if (text.length > MAX_REPLY_LENGTH) throw new UserError("Mesej terlalu panjang");
  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv) throw new UserError("Perbualan tidak dijumpai");
  if (conv.assignedStaffId && conv.assignedStaffId !== staffId && !opts.force) {
    const other = await prisma.staff.findUnique({ where: { id: conv.assignedStaffId }, select: { name: true } });
    throw new UserError(`Sedang dijawab oleh ${other?.name ?? "staf lain"}`);
  }
  if (!conv.lastInboundAt || Date.now() - conv.lastInboundAt.getTime() > REPLY_WINDOW_MS) {
    throw new UserError("Lebih 24 jam — hanya mesej templat dibenarkan");
  }
  let waId: string;
  try {
    waId = (await getWhatsAppClient().sendText(conv.phone, text)).id;
  } catch (err) {
    console.error(`Balasan inbox gagal -> ${maskPhone(conv.phone)} (${err instanceof Error ? err.name : "Error"})`);
    throw new UserError("Mesej gagal dihantar, sila cuba lagi");
  }
  // Replying claims an unassigned conversation; a forced reply (manager/owner) takes it over.
  await prisma.conversation.updateMany({ where: opts.force ? { id } : { id, assignedStaffId: null }, data: { assignedStaffId: staffId } });
  const [msg] = await prisma.$transaction([
    prisma.inboxMessage.create({ data: { conversationId: id, direction: "OUT", body: text, waMessageId: waId, staffId } }),
    prisma.conversation.update({ where: { id }, data: { lastMessageAt: new Date() } }),
  ]);
  return msg;
}

/** Outside the 24h window: send the approved template matching a ticket's current status. */
export async function sendTicketTemplateInConversation(id: string, staffId: string, ticketId: string): Promise<void> {
  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv) throw new UserError("Perbualan tidak dijumpai");
  const t = await prisma.ticket.findUnique({ where: { id: ticketId }, include: { customer: { select: { phone: true } } } });
  if (!t || t.customer.phone !== conv.phone) throw new UserError("Tiket bukan milik pelanggan ini");
  const sent = await notifyTicketEvent(ticketId, { kind: "STATUS", to: t.status }, { onlyPhone: conv.phone });
  if (sent.length === 0) throw new UserError("Tiada templat untuk status tiket ini");
  if (!sent.some((m) => m.status === "SENT")) throw new UserError("Mesej gagal dihantar, sila cuba lagi");
  await prisma.$transaction([
    prisma.inboxMessage.create({ data: { conversationId: id, direction: "OUT", body: `[templat] Tiket ${t.number}: ${t.status}`, waMessageId: sent[0].waMessageId, staffId } }),
    prisma.conversation.update({ where: { id }, data: { lastMessageAt: new Date() } }),
  ]);
  await prisma.conversation.updateMany({ where: { id, assignedStaffId: null }, data: { assignedStaffId: staffId } });
}

export async function markConversationRead(id: string): Promise<void> {
  await prisma.conversation.updateMany({ where: { id, unread: { gt: 0 } }, data: { unread: 0 } });
}

export async function totalUnread(): Promise<number> {
  const r = await prisma.conversation.aggregate({ _sum: { unread: true } });
  return r._sum.unread ?? 0;
}

const RANK: Record<MessageStatus, number> = { QUEUED: 0, FAILED: 1, SENT: 2, DELIVERED: 3, READ: 4 };

/** Applies a Meta status callback by provider id. Never downgrades (a late "sent" after "read" is ignored). */
export async function applyDeliveryStatus(waMessageId: string, status: MessageStatus): Promise<void> {
  // A provider "failed" can follow an accepted "sent"; it must never overwrite delivered/read.
  const lower: MessageStatus[] =
    status === "FAILED" ? ["QUEUED", "SENT"] : (Object.keys(RANK) as MessageStatus[]).filter((s) => RANK[s] < RANK[status]);
  await prisma.outboundMessage.updateMany({
    where: { waMessageId, status: { in: lower } },
    data: { status, ...(status === "FAILED" ? {} : { error: null }) },
  });
}
