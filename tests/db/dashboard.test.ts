import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { createTicket, setTicketEventHandler } from "@/server/tickets";
import { todaySummary } from "@/server/dashboard";
import { UNCLAIMED_WHERE } from "@/server/inbox";
import { getBoard } from "@/server/board";
import { matchesBoardFilter, type BoardFilter } from "@/domain/board";
import type { TicketStatus } from "@prisma/client";
import { resetDb, makeStaff, validInput } from "./helpers";

const H = 3600_000;
const now = new Date("2026-12-08T04:00:00Z"); // KL 12:00, 8 Dec
let staffId: string;

beforeEach(async () => {
  await resetDb();
  setTicketEventHandler(undefined);
  process.env.PUBLIC_BASE_URL = "https://byfix.test";
  staffId = (await makeStaff("mgr")).id;
});
afterAll(() => prisma.$disconnect());

async function seed(data: { status?: TicketStatus; partsEta?: Date; etaDone?: Date; createdAt?: Date } = {}) {
  const t = await createTicket({ ...validInput, etaDone: data.etaDone ?? new Date(now.getTime() + 48 * H) }, staffId);
  const { status, partsEta, etaDone, createdAt } = data;
  await prisma.ticket.update({ where: { id: t.id }, data: { ...(status && { status }), ...(partsEta && { partsEta }), ...(etaDone && { etaDone }), ...(createdAt && { createdAt }) } });
  return t.id;
}

test("counts overdue items", async () => {
  await seed({ status: "SIAP_DIAMBIL" });
  await seed({ status: "TUNGGU_PART", partsEta: new Date(now.getTime() - 24 * H) });
  const s = await todaySummary(now, staffId);
  expect(s.siapBelumDiambil).toBe(1);
  expect(s.partLewat).toBe(1);
  expect(s.lepasAnggaranSiap).toBe(0);
});

test("parts ETA late only after end of KL day", async () => {
  await seed({ status: "TUNGGU_PART", partsEta: new Date("2026-12-08T03:00:00Z") }); // today KL
  expect((await todaySummary(now, staffId)).partLewat).toBe(0);
  expect((await todaySummary(new Date("2026-12-08T16:00:00Z"), staffId)).partLewat).toBe(1);
});

test("dashboard counts equal the filtered board for every linked filter", async () => {
  await seed({ status: "DIAGNOSIS", etaDone: new Date(now.getTime() - H) }); // eta late
  await seed({ status: "SIAP_DIAMBIL", etaDone: new Date(now.getTime() - H) }); // ready, not eta late
  const q = await seed({ status: "MENUNGGU_KELULUSAN" });
  await prisma.quote.create({ data: { ticketId: q, token: "q1", items: [], extraSen: 5000, sentAt: new Date(now.getTime() - 30 * H), wantsCall: true } });
  const q2 = await seed({ status: "MENUNGGU_KELULUSAN" });
  await prisma.quote.create({ data: { ticketId: q2, token: "q2", items: [], extraSen: 5000, sentAt: new Date(now.getTime() - 2 * H) } }); // fresh
  await seed({ status: "TUNGGU_PART", partsEta: new Date(now.getTime() - 3 * 24 * H) });
  const s = await todaySummary(now, staffId);
  const board = await getBoard(now);
  const n = (f: BoardFilter) => board.filter((c) => matchesBoardFilter(c, f, staffId)).length;
  expect([s.siapBelumDiambil, s.kelulusanBelumDijawab, s.partLewat, s.lepasAnggaranSiap, s.nakBercakap]).toEqual([
    n("siap"), n("kelulusan"), n("part"), n("eta"), n("nakbercakap"),
  ]);
  expect([s.siapBelumDiambil, s.kelulusanBelumDijawab, s.partLewat, s.lepasAnggaranSiap, s.nakBercakap]).toEqual([1, 1, 1, 1, 1]);
});

test("inbox: unassigned only, read or not", async () => {
  await prisma.conversation.create({ data: { phone: "60111", unread: 2 } });
  await prisma.conversation.create({ data: { phone: "60112", unread: 0 } });
  await prisma.conversation.create({ data: { phone: "60113", unread: 1, assignedStaffId: staffId } });
  expect((await todaySummary(now, staffId)).inboxBelumDiambil).toBe(2);
});

test("inbox count equals the 'belum' list filter", async () => {
  await prisma.conversation.create({ data: { phone: "60121", unread: 2 } });
  await prisma.conversation.create({ data: { phone: "60122", unread: 0 } }); // read, unassigned
  await prisma.conversation.create({ data: { phone: "60123", unread: 1, assignedStaffId: staffId } });
  const listed = await prisma.conversation.findMany({ where: UNCLAIMED_WHERE });
  expect(listed.map((c) => c.phone).sort()).toEqual(["60121", "60122"]);
  expect((await todaySummary(now, staffId)).inboxBelumDiambil).toBe(listed.length);
});

test("without ticket.view no ticket counts are computed", async () => {
  await seed({ status: "SIAP_DIAMBIL" });
  await prisma.conversation.create({ data: { phone: "60131", unread: 1 } });
  const s = await todaySummary(now, staffId, { tickets: false, inbox: true });
  expect([s.siapBelumDiambil, s.diterimaHariIni, s.dalamProses]).toEqual([0, 0, 0]);
  expect(s.inboxBelumDiambil).toBe(1);
});

test("diterima/selesai use the KL calendar day", async () => {
  await seed({ createdAt: new Date("2026-12-07T16:30:00Z") }); // KL 8 Dec 00:30 -> today
  await seed({ createdAt: new Date("2026-12-07T15:30:00Z") }); // KL 7 Dec 23:30 -> yesterday
  const done = await seed({ status: "SELESAI", createdAt: new Date("2026-12-01T00:00:00Z") });
  await prisma.statusEvent.create({ data: { ticketId: done, from: "SIAP_DIAMBIL", to: "SELESAI", staffId, at: new Date("2026-12-08T15:59:00Z") } });
  const old = await seed({ status: "SELESAI", createdAt: new Date("2026-12-01T00:00:00Z") });
  await prisma.statusEvent.create({ data: { ticketId: old, from: "SIAP_DIAMBIL", to: "SELESAI", staffId, at: new Date("2026-12-08T16:01:00Z") } });
  const s = await todaySummary(now, staffId);
  expect(s.selesaiHariIni).toBe(1);
  expect(s.diterimaHariIni).toBe(1);
});
