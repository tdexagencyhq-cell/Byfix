"use server";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/server/session";
import { can } from "@/domain/permissions";
import { prisma } from "@/server/db";
import { GENERIC_ERROR, UserError } from "@/server/errors";
import { changeStatus, saveQcChecklist } from "@/server/tickets";
import { overrideGuard } from "@/server/overrides";
import { acknowledgeWarning } from "@/server/warnings";
import { resendMessage } from "@/server/notifications";
import { addAfterPhotos, addNote, createQuote, recordPayment, revealPassword, staffDecideQuote, withdrawQuote, type PaymentMethod } from "@/server/quotes";
import { getTimeline, statusOptions, type StatusOption, type TimelineItem } from "@/server/board";
import { parsePriceSen } from "@/domain/price";
import { STATUS_LABEL, type TicketStatus } from "@/domain/status";
import type { DeviceSecret } from "@/domain/password-vault";

type Err = { ok: false; error: string };
/** Only known domain messages reach the UI; anything else is logged and hidden. */
const msg = (e: unknown): Err => {
  if (e instanceof UserError) return { ok: false, error: e.message };
  console.error("staff action failed", e);
  return { ok: false, error: GENERIC_ERROR };
};

export interface DrawerData {
  id: string;
  number: string;
  statusLabel: string;
  canInbox: boolean;
  version: number;
  device: string;
  customerName: string;
  tags: string[];
  phone: string;
  altPhone: string | null;
  timeline: TimelineItem[];
  options: StatusOption[];
}

export async function loadDrawerAction(ticketId: string): Promise<{ ok: true; data: DrawerData } | Err> {
  const staff = await requireStaff("ticket.view");
  const t = await prisma.ticket.findUnique({ where: { id: ticketId }, include: { customer: true } });
  if (!t) return { ok: false, error: "Tiket tidak dijumpai" };
  return {
    ok: true,
    data: {
      id: t.id,
      number: t.number,
      statusLabel: STATUS_LABEL[t.status],
      canInbox: can(staff.roles, "inbox.use"),
      version: t.version,
      device: `${t.brand} ${t.model}`,
      customerName: t.customer.name,
      tags: t.customer.tags,
      phone: t.customer.phone,
      altPhone: t.altPhone,
      timeline: await getTimeline(t.id),
      options: await statusOptions(t.id),
    },
  };
}

export async function addNoteAction(ticketId: string, body: string): Promise<{ ok: true } | Err> {
  const staff = await requireStaff("ticket.view");
  try {
    await addNote(ticketId, staff.id, String(body));
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return msg(e);
  }
}

export async function changeStatusAction(
  ticketId: string,
  to: TicketStatus,
  expectedVersion: number,
  partsEta?: string,
  overrideId?: string,
): Promise<{ ok: true } | Err> {
  const staff = await requireStaff("ticket.status");
  try {
    let eta: Date | undefined;
    if (partsEta) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(partsEta)) return { ok: false, error: "Tarikh part tidak sah" };
      eta = new Date(`${partsEta}T00:00:00+08:00`);
    }
    await changeStatus(ticketId, to, staff.id, expectedVersion, { partsEta: eta, overrideId: overrideId || undefined });
    revalidatePath("/papan");
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return msg(e);
  }
}

export async function createQuoteAction(
  ticketId: string,
  input: { items: { label: string; priceRm: string }[]; mediaKeys: string[]; gradeOptionIds: string[] },
): Promise<{ ok: true; autoApproved: boolean } | Err> {
  const staff = await requireStaff("ticket.quote");
  try {
    const items = input.items.map((i) => {
      const priceSen = parsePriceSen(i.priceRm);
      if (priceSen == null) throw new Error(`Harga tidak sah: ${i.priceRm}`);
      return { label: i.label, priceSen };
    });
    const q = await createQuote(ticketId, staff.id, { items, mediaKeys: input.mediaKeys, gradeOptionIds: input.gradeOptionIds });
    revalidatePath("/papan");
    revalidatePath(`/tiket/${ticketId}`);
    // No customer link is returned to staff: the customer decides from WhatsApp, staff record calls via staffDecideQuote.
    return { ok: true, autoApproved: q.autoApproved };
  } catch (e) {
    return msg(e);
  }
}

export async function revealPasswordAction(ticketId: string): Promise<{ ok: true; secret: DeviceSecret } | Err> {
  // canViewPassword (assigned TECHNICIAN only) is enforced inside revealPassword.
  const staff = await requireStaff("ticket.view");
  try {
    return { ok: true, secret: await revealPassword(ticketId, staff.id) };
  } catch (e) {
    return msg(e);
  }
}

export async function recordPaymentAction(
  ticketId: string,
  input: { method: PaymentMethod; amountRm: string; testedInFrontOfCustomer: boolean },
): Promise<{ ok: true } | Err> {
  const staff = await requireStaff("payment.record");
  try {
    const raw = input.amountRm.trim();
    // Refunds (negative balance) are typed with a leading minus.
    const neg = raw.startsWith("-");
    const parsed = parsePriceSen(neg ? raw.slice(1) : raw);
    if (parsed == null) return { ok: false, error: "Jumlah bayaran tidak sah" };
    await recordPayment(ticketId, staff.id, {
      method: input.method,
      amountSen: neg ? -parsed : parsed,
      testedInFrontOfCustomer: input.testedInFrontOfCustomer,
    });
    revalidatePath("/papan");
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return msg(e);
  }
}

export async function addAfterPhotosAction(ticketId: string, keys: string[]): Promise<{ ok: true } | Err> {
  await requireStaff("ticket.status");
  try {
    await addAfterPhotos(ticketId, keys);
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return msg(e);
  }
}

export async function staffDecideQuoteAction(
  ticketId: string,
  quoteId: string,
  decision: "SETUJU" | "TOLAK",
  note: string,
  optionId: string | null,
): Promise<{ ok: true } | Err> {
  const staff = await requireStaff("ticket.quote");
  try {
    const q = await prisma.quote.findUnique({ where: { id: String(quoteId) }, select: { ticketId: true } });
    if (!q || q.ticketId !== ticketId) return { ok: false, error: "Sebut harga tidak dijumpai" };
    await staffDecideQuote(quoteId, staff.id, decision, String(note), optionId);
    revalidatePath("/papan");
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return msg(e);
  }
}

export async function withdrawQuoteAction(ticketId: string, quoteId: string, note: string): Promise<{ ok: true } | Err> {
  const staff = await requireStaff("ticket.quote");
  try {
    const q = await prisma.quote.findUnique({ where: { id: String(quoteId) }, select: { ticketId: true } });
    if (!q || q.ticketId !== ticketId) return { ok: false, error: "Sebut harga tidak dijumpai" };
    await withdrawQuote(quoteId, staff.id, String(note));
    revalidatePath("/papan");
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return msg(e);
  }
}

export async function resendMessageAction(ticketId: string, messageId: string): Promise<{ ok: true; sent: boolean } | Err> {
  await requireStaff("message.resend");
  try {
    const own = await prisma.outboundMessage.findFirst({ where: { id: messageId, ticketId }, select: { id: true } });
    if (!own) return { ok: false, error: "Mesej tidak dijumpai" };
    const m = await resendMessage(messageId);
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true, sent: m.status === "SENT" };
  } catch (e) {
    return msg(e);
  }
}

/** Creates an AFTER_PHOTOS override bound to this ticket; manager/owner only (checked in overrideGuard). */
export async function overrideAfterPhotosAction(ticketId: string, reason: string): Promise<{ ok: true; overrideId: string } | Err> {
  const staff = await requireStaff("ticket.status");
  try {
    const o = await overrideGuard({ staffId: staff.id, guard: "AFTER_PHOTOS", reason: String(reason), ticketId });
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true, overrideId: o.id };
  } catch (e) {
    return msg(e);
  }
}

export async function acknowledgeWarningAction(ticketId: string, code: string): Promise<{ ok: true } | Err> {
  const staff = await requireStaff("ticket.view");
  try {
    await acknowledgeWarning(ticketId, String(code), staff.id);
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return msg(e);
  }
}

export async function saveQcChecklistAction(ticketId: string, items: Record<string, string>): Promise<{ ok: true } | Err> {
  const staff = await requireStaff("ticket.status");
  try {
    const clean = Object.fromEntries(Object.entries(items ?? {}).map(([k, v]) => [String(k), String(v)]));
    await saveQcChecklist(String(ticketId), staff.id, clean);
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return msg(e);
  }
}
