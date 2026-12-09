import { prisma } from "./db";
import { getBoard } from "./board";
import { endOfKlDay, matchesBoardFilter, startOfKlDay } from "@/domain/board";
import type { TodaySummary } from "@/domain/today";

/**
 * Action counts for the "Hari ini" dashboard. Ticket counts come from the same board cards and
 * matchesBoardFilter() the /papan filters use, so a count always equals what its link shows.
 */
export async function todaySummary(now: Date, staffId: string): Promise<TodaySummary> {
  const from = new Date(startOfKlDay(now));
  const to = new Date(endOfKlDay(now));
  const [cards, inboxBelumDiambil, diterimaHariIni, selesai] = await Promise.all([
    getBoard(now),
    prisma.conversation.count({ where: { unread: { gt: 0 }, assignedStaffId: null } }),
    prisma.ticket.count({ where: { createdAt: { gte: from, lt: to } } }),
    prisma.statusEvent.findMany({ where: { to: "SELESAI", at: { gte: from, lt: to } }, select: { ticketId: true }, distinct: ["ticketId"] }),
  ]);
  const n = (f: Parameters<typeof matchesBoardFilter>[1]) => cards.filter((c) => matchesBoardFilter(c, f, staffId)).length;
  return {
    siapBelumDiambil: n("siap"),
    kelulusanBelumDijawab: n("kelulusan"),
    partLewat: n("part"),
    lepasAnggaranSiap: n("eta"),
    nakBercakap: n("nakbercakap"),
    inboxBelumDiambil,
    diterimaHariIni,
    selesaiHariIni: selesai.length,
    dalamProses: cards.filter((c) => c.status !== "SIAP_DIAMBIL").length,
  };
}
