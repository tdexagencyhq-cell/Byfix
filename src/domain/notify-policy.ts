import type { TicketStatus } from "@/domain/status";
import type { QuoteDecision } from "@/domain/approval";

export type NotifyEvent =
  | { kind: "STATUS"; to: TicketStatus }
  | { kind: "PARTS_LATE" }
  | { kind: "QUOTE_SENT" }
  | { kind: "QUOTE_REMINDER" }
  /** An extra within the customer's limit was auto-approved: the customer is informed, not asked. */
  | { kind: "QUOTE_AUTO_APPROVED"; quoteId: string };

const NOTIFY_STATUSES: readonly TicketStatus[] = [
  "DITERIMA",
  "MENUNGGU_KELULUSAN",
  "TUNGGU_PART",
  "SIAP_DIAMBIL",
  "SELESAI",
  // Customer must collect the device and pay the diagnosis fee.
  "TIDAK_DAPAT_DIBAIKI",
];

const REMINDER_DELAY_MS = 24 * 60 * 60 * 1000;

/** Whether a WhatsApp notification should be sent for this event. */
export function shouldNotify(e: NotifyEvent): boolean {
  switch (e.kind) {
    case "STATUS":
      return NOTIFY_STATUSES.includes(e.to);
    case "PARTS_LATE":
    case "QUOTE_SENT":
    case "QUOTE_REMINDER":
    case "QUOTE_AUTO_APPROVED":
      return true;
  }
}

/** A quote reminder is due once, 24h or more after it was sent, while still undecided. */
export function needsReminder(
  q: { sentAt: Date; decision: QuoteDecision | null; remindedAt: Date | null },
  now: Date,
): boolean {
  if (q.decision !== null) return false;
  if (q.remindedAt !== null) return false;
  return now.getTime() - q.sentAt.getTime() >= REMINDER_DELAY_MS;
}

/** Primary and alternate phone numbers, deduplicated. */
export function recipients(t: { primaryPhone: string; altPhone: string | null }): string[] {
  const list = [t.primaryPhone, t.altPhone];
  return [...new Set(list.filter((p): p is string => p !== null && p !== ""))];
}
