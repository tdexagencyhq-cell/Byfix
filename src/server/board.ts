import { prisma } from "./db";
import { BOARD_COLUMNS, ticketFlags, type Flags } from "@/domain/board";
import { checkTransition, nextStatuses, STATUS_LABEL, type TicketStatus } from "@/domain/status";
import { formatRM } from "@/domain/money";
import { QC_INCOMPLETE, qcComplete } from "@/domain/qc";
import { GUARD_LABEL, isOverridableGuard } from "@/domain/warnings";

export interface BoardCard {
  id: string;
  number: string;
  status: TicketStatus;
  device: string;
  customerName: string;
  techId: string | null;
  techName: string | null;
  etaDone: string;
  partsEta: string | null;
  flags: Flags;
}

export async function getBoard(now = new Date()): Promise<BoardCard[]> {
  const tickets = await prisma.ticket.findMany({
    where: { status: { in: [...BOARD_COLUMNS] } },
    include: { customer: { select: { name: true } }, quotes: { where: { decision: null, autoApproved: false } } },
    orderBy: { etaDone: "asc" },
  });
  const techIds = [...new Set(tickets.map((t) => t.assignedTechId).filter((x): x is string => !!x))];
  const techs = await prisma.staff.findMany({ where: { id: { in: techIds } }, select: { id: true, name: true } });
  const nameOf = new Map(techs.map((t) => [t.id, t.name]));
  return tickets.map((t) => {
    const open = t.quotes.map((q) => q.sentAt.getTime());
    return {
      id: t.id,
      number: t.number,
      status: t.status,
      device: `${t.brand} ${t.model}`,
      customerName: t.customer.name,
      techId: t.assignedTechId,
      techName: t.assignedTechId ? (nameOf.get(t.assignedTechId) ?? null) : null,
      etaDone: t.etaDone.toISOString(),
      partsEta: t.partsEta?.toISOString() ?? null,
      flags: ticketFlags(
        {
          status: t.status,
          etaDone: t.etaDone,
          partsEta: t.partsEta,
          oldestOpenQuoteAt: open.length ? new Date(Math.min(...open)) : null,
          wantsCall: t.quotes.some((q) => q.wantsCall),
        },
        now,
      ),
    };
  });
}

export interface TimelineItem {
  kind: "STATUS" | "NOTE" | "MESSAGE" | "QUOTE" | "PASSWORD" | "OVERRIDE";
  at: string;
  text: string;
  /** Failed outbound message: shown in red. */
  failed?: boolean;
  /** Set on failed messages so the UI can offer "Hantar semula". */
  messageId?: string;
}

export async function getTimeline(ticketId: string): Promise<TimelineItem[]> {
  const [events, notes, messages, quotes, access, overrides] = await Promise.all([
    prisma.statusEvent.findMany({ where: { ticketId } }),
    prisma.ticketNote.findMany({ where: { ticketId } }),
    prisma.outboundMessage.findMany({ where: { ticketId } }),
    prisma.quote.findMany({ where: { ticketId } }),
    prisma.passwordAccess.findMany({ where: { ticketId } }),
    prisma.override.findMany({ where: { ticketId, usedAt: { not: null } } }),
  ]);
  const staffIds = [...new Set([...events.map((e) => e.staffId), ...notes.map((n) => n.staffId), ...access.map((a) => a.staffId), ...overrides.map((o) => o.staffId)])];
  const staff = await prisma.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } });
  const who = (id: string) => (id === "pelanggan" ? "Pelanggan" : (staff.find((s) => s.id === id)?.name ?? "Staf"));

  const items: TimelineItem[] = [];
  for (const e of events) {
    items.push({ kind: "STATUS", at: e.at.toISOString(), text: `${who(e.staffId)}: ${STATUS_LABEL[e.from]} → ${STATUS_LABEL[e.to]}` });
  }
  for (const n of notes) items.push({ kind: "NOTE", at: n.at.toISOString(), text: `Nota (${who(n.staffId)}): ${n.body}` });
  for (const m of messages) {
    items.push({
      kind: "MESSAGE",
      at: m.createdAt.toISOString(),
      text: m.status === "FAILED" ? `Mesej gagal dihantar (${m.template})` : `Mesej ${m.template} (${m.status === "SENT" ? "dihantar" : "dalam baris"})`,
      failed: m.status === "FAILED",
      ...(m.status === "FAILED" && { messageId: m.id }),
    });
  }
  for (const q of quotes) {
    items.push({ kind: "QUOTE", at: q.sentAt.toISOString(), text: `Sebut harga kerosakan tambahan ${formatRM(q.extraSen)}${q.autoApproved ? " (lulus automatik)" : ""}` });
    if (q.wantsCallAt) items.push({ kind: "QUOTE", at: q.wantsCallAt.toISOString(), text: "Pelanggan nak bercakap dengan technician" });
    if (q.decision && q.decidedAt && !q.autoApproved) {
      const d = q.decision === "SETUJU" ? "SETUJU" : "TOLAK";
      const by = q.decidedBy ?? "";
      const text = by.startsWith("tarik:")
        ? "Sebut harga ditarik balik oleh staf"
        : by.startsWith("staf:")
          ? `Staf merekod keputusan pelanggan: ${d}${q.chosenGrade ? ` (${q.chosenGrade})` : ""}`
          : `Pelanggan ${d}${q.chosenGrade ? ` (${q.chosenGrade})` : ""}`;
      items.push({ kind: "QUOTE", at: q.decidedAt.toISOString(), text });
    }
  }
  for (const a of access) items.push({ kind: "PASSWORD", at: a.at.toISOString(), text: `${who(a.staffId)} melihat password` });
  for (const o of overrides) {
    const label = isOverridableGuard(o.guard) ? GUARD_LABEL[o.guard] : o.guard;
    items.push({ kind: "OVERRIDE", at: (o.usedAt ?? o.at).toISOString(), text: `Override ${label} oleh ${who(o.staffId)}: ${o.reason}` });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

export interface StatusOption {
  to: TicketStatus;
  label: string;
  /** Why this change is blocked right now, if it is. */
  reason: string | null;
  needsPartsEta: boolean;
  /** Overridable guard behind `reason`, if any. */
  guard: "AFTER_PHOTOS" | null;
}

/** Legal next statuses with the guard reason (computed from DB state) for inline display. */
export async function statusOptions(ticketId: string): Promise<StatusOption[]> {
  const t = await prisma.ticket.findUniqueOrThrow({ where: { id: ticketId } });
  const [beforePhotos, afterPhotos, pendingQuotes] = await Promise.all([
    prisma.ticketPhoto.count({ where: { ticketId, phase: "BEFORE" } }),
    prisma.ticketPhoto.count({ where: { ticketId, phase: "AFTER" } }),
    prisma.quote.count({ where: { ticketId, decision: null, autoApproved: false } }),
  ]);
  // Menunggu kelulusan is entered only by sending a quote (Kerosakan tambahan), never by a status button.
  return nextStatuses(t.status).filter((to) => to !== "MENUNGGU_KELULUSAN").map((to) => {
    const needsPartsEta = to === "TUNGGU_PART" && t.partsEta === null;
    const res = checkTransition(t.status, to, {
      beforePhotos,
      afterPhotos,
      // The ETA is collected via the date picker, so don't block on it here.
      partsEta: to === "TUNGGU_PART" ? (t.partsEta ?? new Date()) : t.partsEta,
      paymentRecorded: t.paymentSen !== null,
      pendingQuote: pendingQuotes > 0,
      qcComplete: qcComplete(t.qcChecklist),
    });
    // Only the AFTER photo guard is overridable; the post-repair checklist never is.
    const photoGuard = !res.ok && to === "SIAP_DIAMBIL" && afterPhotos < 3 && res.reason !== QC_INCOMPLETE;
    return { to, label: STATUS_LABEL[to], reason: res.ok ? null : res.reason, needsPartsEta, guard: photoGuard ? "AFTER_PHOTOS" : null };
  });
}
