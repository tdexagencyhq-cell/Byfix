import { prisma } from "./db";
import { getBoard } from "./board";
import { UNCLAIMED_WHERE } from "./inbox";
import { endOfKlDay, matchesBoardFilter, startOfKlDay } from "@/domain/board";
import type { TodaySummary } from "@/domain/today";

/**
 * Action counts for the "Hari ini" dashboard. Ticket counts come from the same board cards and
 * matchesBoardFilter() the /papan filters use, so a count always equals what its link shows.
 */
export async function todaySummary(
  now: Date,
  staffId: string,
  opts: { tickets: boolean; inbox: boolean } = { tickets: true, inbox: true },
): Promise<TodaySummary> {
  const from = new Date(startOfKlDay(now));
  const to = new Date(endOfKlDay(now));
  // getBoard is reused deliberately (single source for the overdue flags) but skipped without ticket.view.
  const [cards, inboxBelumDiambil, diterimaHariIni, selesaiHariIni] = await Promise.all([
    opts.tickets ? getBoard(now) : Promise.resolve([]),
    opts.inbox ? prisma.conversation.count({ where: UNCLAIMED_WHERE }) : Promise.resolve(0),
    opts.tickets ? prisma.ticket.count({ where: { createdAt: { gte: from, lt: to } } }) : Promise.resolve(0),
    opts.tickets ? prisma.ticket.count({ where: { events: { some: { to: "SELESAI", at: { gte: from, lt: to } } } } }) : Promise.resolve(0),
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
    selesaiHariIni,
    // "Dalam proses" = open tickets not yet ready for collection.
    dalamProses: cards.filter((c) => c.status !== "SIAP_DIAMBIL").length,
  };
}
