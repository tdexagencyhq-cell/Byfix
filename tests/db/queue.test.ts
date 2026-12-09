import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { issueQueueNumber, callNext, tvState } from "@/server/queue";
import { tvTokenValid } from "@/server/tv";
import { createTicket } from "@/server/tickets";
import { resetDb, makeStaff, validInput } from "./helpers";

let staffId: string;
const day1 = new Date("2026-12-08T04:00:00Z"); // 12:00 KL
const day2 = new Date("2026-12-09T04:00:00Z");
beforeEach(async () => {
  await resetDb();
  staffId = (await makeStaff()).id;
});
afterAll(() => prisma.$disconnect());

test("daily numbering resets per KL day", async () => {
  expect((await issueQueueNumber(day1)).number).toBe("A001");
  expect((await issueQueueNumber(day1)).number).toBe("A002");
  expect((await issueQueueNumber(day2)).number).toBe("A001");
  // 23:30 UTC on 12-08 is already 07:30 KL on 12-09
  expect((await issueQueueNumber(new Date("2026-12-08T23:30:00Z"))).number).toBe("A002");
});

test("concurrent issue gives unique numbers", async () => {
  const r = await Promise.all(Array.from({ length: 15 }, () => issueQueueNumber(day1)));
  expect(new Set(r.map((e) => e.number)).size).toBe(15);
});

test("continues past 999 without wrapping", async () => {
  await prisma.queueCounter.create({ data: { day: "2026-12-08", last: 999 } });
  expect((await issueQueueNumber(day1)).number).toBe("A1000");
});

test("callNext advances and completes the previous", async () => {
  await issueQueueNumber(day1);
  await issueQueueNumber(day1);
  expect((await callNext(staffId, day1))!.number).toBe("A001");
  expect((await callNext(staffId, day1))!.number).toBe("A002");
  expect((await tvState(day1)).serving).toBe("A002");
  const rows = await prisma.queueEntry.findMany({ orderBy: { seq: "asc" } });
  expect(rows.map((r) => r.status)).toEqual(["SELESAI", "DILAYAN"]);
  expect(await callNext(staffId, day1)).toBeNull();
  expect((await tvState(day1)).serving).toBe("A002");
});

test("callNext never calls yesterday's entries and only completes today's", async () => {
  const old = await issueQueueNumber(day1);
  await prisma.queueEntry.update({ where: { id: old.id }, data: { status: "DILAYAN" } });
  await issueQueueNumber(day2);
  expect((await callNext(staffId, day2))!.number).toBe("A001");
  expect((await prisma.queueEntry.findUnique({ where: { id: old.id } }))!.status).toBe("DILAYAN");
  expect(await callNext(staffId, day2)).toBeNull();
});

test("concurrent callNext never double-calls", async () => {
  for (let i = 0; i < 6; i++) await issueQueueNumber(day1);
  const r = await Promise.all(Array.from({ length: 6 }, () => callNext(staffId, day1)));
  expect(new Set(r.map((e) => e!.number)).size).toBe(6);
  expect((await prisma.queueEntry.count({ where: { status: "DILAYAN" } }))).toBe(1);
});

test("tvState: next max 3, avgWait rounded, no entries -> zero", async () => {
  expect(await tvState(day1)).toEqual({ serving: null, next: [], readyForPickup: [], avgWaitMin: 0 });
  for (let i = 0; i < 5; i++) await issueQueueNumber(day1);
  expect((await tvState(day1)).next).toEqual(["A001", "A002", "A003"]);
  await callNext(staffId, new Date(day1.getTime() + 5 * 60_000)); // waited 5 min
  await callNext(staffId, new Date(day1.getTime() + 8 * 60_000)); // waited 8 min -> mean 6.5 -> 7
  const s = await tvState(day1);
  expect(s.avgWaitMin).toBe(7);
  expect(s.serving).toBe("A002");
  expect(s.next).toEqual(["A003", "A004", "A005"]);
});

test("tv shows no personal data; ready list is numbers only, oldest first, capped at 20", async () => {
  const numbers: string[] = [];
  for (let i = 0; i < 22; i++) {
    const t = await createTicket({ ...validInput, name: "Ali Bin Abu", phone: `01234567${String(i).padStart(2, "0")}` }, staffId);
    await prisma.ticket.update({ where: { id: t.id }, data: { status: "SIAP_DIAMBIL" } });
    numbers.push(t.number);
  }
  const s = await tvState(day1);
  expect(s.readyForPickup).toEqual(numbers.slice(0, 20));
  const json = JSON.stringify(s);
  expect(json).not.toContain("Ali");
  expect(json).not.toContain("iPhone");
  expect(Object.keys(s).sort()).toEqual(["avgWaitMin", "next", "readyForPickup", "serving"]);
});

test("queue entry survives draft deletion and links to ticket", async () => {
  const e = await issueQueueNumber(day1, { draftId: "gone-draft" });
  expect(e.draftId).toBe("gone-draft");
  const t = await createTicket(validInput, staffId);
  await prisma.queueEntry.update({ where: { id: e.id }, data: { ticketId: t.id } });
  expect((await prisma.queueEntry.findUnique({ where: { id: e.id } }))!.ticketId).toBe(t.id);
});

test("tv token: constant-time compare, fails closed when unset", () => {
  const old = process.env.TV_TOKEN;
  try {
    process.env.TV_TOKEN = "";
    expect(tvTokenValid("")).toBe(false);
    expect(tvTokenValid(undefined)).toBe(false);
    process.env.TV_TOKEN = "secret-token-0123456789-abcdef";
    expect(tvTokenValid("secret-token-0123456789-abcdef")).toBe(true);
    expect(tvTokenValid("secret-token-0123456789-abcdeF")).toBe(false);
    expect(tvTokenValid(["secret-token-0123456789-abcdef"])).toBe(false);
  } finally {
    process.env.TV_TOKEN = old;
  }
});
