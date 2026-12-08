"use server";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/server/session";
import { prisma } from "@/server/db";
import { changeStatus } from "@/server/tickets";
import { addAfterPhotos, addNote, createQuote, quotePath, recordPayment, revealPassword, type PaymentMethod } from "@/server/quotes";
import { getTimeline, statusOptions, type StatusOption, type TimelineItem } from "@/server/board";
import { parsePriceSen } from "@/domain/price";
import { STATUS_LABEL, type TicketStatus } from "@/domain/status";
import type { DeviceSecret } from "@/domain/password-vault";

type Err = { ok: false; error: string };
const msg = (e: unknown, fallback: string): Err => ({ ok: false, error: e instanceof Error ? e.message : fallback });

export interface DrawerData {
  id: string;
  number: string;
  statusLabel: string;
  version: number;
  device: string;
  customerName: string;
  phone: string;
  altPhone: string | null;
  timeline: TimelineItem[];
  options: StatusOption[];
}

export async function loadDrawerAction(ticketId: string): Promise<{ ok: true; data: DrawerData } | Err> {
  await requireStaff("ticket.status");
  const t = await prisma.ticket.findUnique({ where: { id: ticketId }, include: { customer: true } });
  if (!t) return { ok: false, error: "Tiket tidak dijumpai" };
  return {
    ok: true,
    data: {
      id: t.id,
      number: t.number,
      statusLabel: STATUS_LABEL[t.status],
      version: t.version,
      device: `${t.brand} ${t.model}`,
      customerName: t.customer.name,
      phone: t.customer.phone,
      altPhone: t.altPhone,
      timeline: await getTimeline(t.id),
      options: await statusOptions(t.id),
    },
  };
}

export async function addNoteAction(ticketId: string, body: string): Promise<{ ok: true } | Err> {
  const staff = await requireStaff("ticket.status");
  try {
    await addNote(ticketId, staff.id, String(body));
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return msg(e, "Gagal menyimpan nota");
  }
}

export async function changeStatusAction(
  ticketId: string,
  to: TicketStatus,
  expectedVersion: number,
  partsEta?: string,
): Promise<{ ok: true } | Err> {
  const staff = await requireStaff("ticket.status");
  try {
    let eta: Date | undefined;
    if (partsEta) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(partsEta)) return { ok: false, error: "Tarikh part tidak sah" };
      eta = new Date(`${partsEta}T00:00:00+08:00`);
    }
    await changeStatus(ticketId, to, staff.id, expectedVersion, { partsEta: eta });
    revalidatePath("/papan");
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return msg(e, "Gagal menukar status");
  }
}

export async function createQuoteAction(
  ticketId: string,
  input: { items: { label: string; priceRm: string }[]; mediaKeys: string[]; gradeOptionIds: string[] },
): Promise<{ ok: true; path: string } | Err> {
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
    const c = await prisma.ticket.findUniqueOrThrow({ where: { id: ticketId }, select: { customer: { select: { phone: true } } } });
    return { ok: true, path: quotePath(q.token, c.customer.phone) };
  } catch (e) {
    return msg(e, "Gagal menghantar sebut harga");
  }
}

export async function revealPasswordAction(ticketId: string): Promise<{ ok: true; secret: DeviceSecret } | Err> {
  const staff = await requireStaff("ticket.status");
  try {
    return { ok: true, secret: await revealPassword(ticketId, staff.id) };
  } catch (e) {
    return msg(e, "Gagal membuka password");
  }
}

export async function recordPaymentAction(
  ticketId: string,
  input: { method: PaymentMethod; amountRm: string; testedInFrontOfCustomer: boolean },
): Promise<{ ok: true } | Err> {
  const staff = await requireStaff("ticket.status");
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
    return msg(e, "Gagal merekod bayaran");
  }
}

export async function addAfterPhotosAction(ticketId: string, keys: string[]): Promise<{ ok: true } | Err> {
  await requireStaff("ticket.status");
  try {
    await addAfterPhotos(ticketId, keys);
    revalidatePath(`/tiket/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return msg(e, "Gagal menyimpan gambar");
  }
}
