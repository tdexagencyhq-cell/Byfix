import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { createTicket, setTicketEventHandler } from "@/server/tickets";
import { resendMessage } from "@/server/notifications";
import { runJobs, STUCK_ERROR } from "@/server/jobs";
import { FakeStorage } from "@/server/storage";
import { FakeWhatsAppClient, setWhatsAppClient } from "@/server/whatsapp/client";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/jobs/route";
import { resetDb, makeStaff, validInput, addPhotos } from "./helpers";

const fake = new FakeWhatsAppClient();
const storage = new FakeStorage();
let counterId: string;
const H = 3600_000;
const T0 = new Date("2026-12-01T02:00:00Z");

beforeEach(async () => {
  await resetDb();
  fake.reset();
  storage.objects.clear();
  setWhatsAppClient(fake);
  setTicketEventHandler(undefined);
  process.env.PUBLIC_BASE_URL = "https://byfix.test";
  counterId = (await makeStaff("counter1")).id;
});
afterAll(async () => {
  setWhatsAppClient(null);
  await prisma.$disconnect();
});

async function mk(data: Record<string, unknown> = {}) {
  const t = await createTicket(validInput, counterId);
  await prisma.outboundMessage.deleteMany();
  fake.reset();
  return prisma.ticket.update({ where: { id: t.id }, data });
}

test("quote reminder sent once after 24h, to both numbers with signed links", async () => {
  const t = await mk({ status: "MENUNGGU_KELULUSAN", altPhone: "60198765432" });
  const q = await prisma.quote.create({ data: { ticketId: t.id, token: "tok1", items: [], extraSen: 5000, mediaKeys: [], sentAt: T0 } });
  expect((await runJobs(new Date(T0.getTime() + 23 * H), storage)).quoteReminders).toBe(0);
  expect((await runJobs(new Date(T0.getTime() + 24 * H), storage)).quoteReminders).toBe(1);
  expect(fake.calls).toHaveLength(2);
  expect(fake.calls.every((c) => c.name === "byfix_kelulusan_ingat" && c.params[1].includes(`/q/${q.token}?`))).toBe(true);
  expect((await runJobs(new Date(T0.getTime() + 25 * H), storage)).quoteReminders).toBe(0);
  expect(fake.calls).toHaveLength(2);
});

test("no reminder for decided quotes or tickets that moved on", async () => {
  const a = await mk({ status: "MENUNGGU_KELULUSAN" });
  await prisma.quote.create({ data: { ticketId: a.id, token: "a", items: [], extraSen: 1, mediaKeys: [], sentAt: T0, decision: "TOLAK" } });
  const b = await mk({ status: "SEDANG_BAIKI" });
  await prisma.quote.create({ data: { ticketId: b.id, token: "b", items: [], extraSen: 1, mediaKeys: [], sentAt: T0 } });
  expect((await runJobs(new Date(T0.getTime() + 30 * H), storage)).quoteReminders).toBe(0);
});

test("parts late once per ETA; a new ETA can alert again", async () => {
  const eta = new Date("2026-12-04T16:00:00Z"); // 5 Dec 00:00 KL
  const t = await mk({ status: "TUNGGU_PART", partsEta: eta });
  expect((await runJobs(new Date("2026-12-05T10:00:00Z"), storage)).partsLate).toBe(0); // ETA day not over
  const after = new Date("2026-12-05T17:00:00Z"); // 6 Dec 01:00 KL
  expect((await runJobs(after, storage)).partsLate).toBe(1);
  expect(fake.calls.map((c) => c.name)).toEqual(["byfix_part_lewat"]);
  expect((await runJobs(after, storage)).partsLate).toBe(0);
  await prisma.ticket.update({ where: { id: t.id }, data: { partsEta: new Date("2026-12-05T16:00:00Z") } });
  expect((await runJobs(new Date("2026-12-07T01:00:00Z"), storage)).partsLate).toBe(1);
});

test("overlapping runs do not double-send", async () => {
  const t = await mk({ status: "TUNGGU_PART", partsEta: new Date("2026-12-04T16:00:00Z") });
  const now = new Date("2026-12-06T01:00:00Z");
  const [a, b] = await Promise.all([runJobs(now, storage), runJobs(now, storage)]);
  expect(a.partsLate + b.partsLate).toBe(1);
  expect(fake.calls).toHaveLength(1);
  expect(t.id).toBeTruthy();
});

async function withPhotos(data: Record<string, unknown>) {
  const t = await mk({ status: "SELESAI", ...data });
  await addPhotos(t.id, "AFTER");
  for (const p of await prisma.ticketPhoto.findMany()) storage.objects.set(p.storageKey, { body: Buffer.from("x"), contentType: "image/jpeg" });
  storage.objects.set("sig/1.png", { body: Buffer.from("s"), contentType: "image/png" });
  return t;
}

test("photos purged after warranty; signature and ticket kept; audited once", async () => {
  const t = await withPhotos({ warrantyEndsAt: new Date("2026-12-10T00:00:00Z") });
  await prisma.quote.create({ data: { ticketId: t.id, token: "m", items: [], extraSen: 1, mediaKeys: ["quote/m1.jpg"] } });
  storage.objects.set("quote/m1.jpg", { body: Buffer.from("m"), contentType: "image/jpeg" });
  expect((await runJobs(new Date("2026-12-09T00:00:00Z"), storage)).photosPurged).toBe(0);
  expect((await runJobs(new Date("2026-12-11T00:00:00Z"), storage)).photosPurged).toBe(6);
  expect([...storage.objects.keys()]).toEqual(["sig/1.png"]);
  expect((await prisma.quote.findFirstOrThrow()).mediaKeys).toEqual([]);
  expect(await prisma.ticket.count()).toBe(1);
  expect((await runJobs(new Date("2026-12-12T00:00:00Z"), storage)).photosPurged).toBe(0);
  expect(await prisma.auditLog.findMany({ where: { action: "photos.purge", targetId: t.id } })).toHaveLength(1);
});

test("no warranty: paidAt + 30d, else SELESAI event + 30d", async () => {
  const paid = await withPhotos({ paidAt: new Date("2026-11-01T00:00:00Z") });
  const unpaid = await withPhotos({});
  await prisma.statusEvent.create({ data: { ticketId: unpaid.id, from: "TIDAK_DAPAT_DIBAIKI", to: "SELESAI", staffId: counterId, at: new Date("2026-11-20T00:00:00Z") } });
  expect((await runJobs(new Date("2026-12-02T00:00:00Z"), storage)).photosPurged).toBe(6);
  expect(await prisma.ticketPhoto.count({ where: { ticketId: paid.id } })).toBe(0);
  expect(await prisma.ticketPhoto.count({ where: { ticketId: unpaid.id } })).toBe(6);
  expect((await runJobs(new Date("2026-12-21T00:00:00Z"), storage)).photosPurged).toBe(6);
});

test("storage delete failure leaves the row for next run", async () => {
  await withPhotos({ warrantyEndsAt: new Date("2026-12-10T00:00:00Z") });
  const flaky = new FakeStorage();
  flaky.objects.set("x", { body: Buffer.from("x"), contentType: "a" });
  const orig = flaky.delete.bind(flaky);
  flaky.delete = async (k: string) => {
    if (k === "a") throw new Error("boom");
    return orig(k);
  };
  const now = new Date("2026-12-11T00:00:00Z");
  expect((await runJobs(now, flaky)).photosPurged).toBe(5);
  expect(await prisma.ticketPhoto.count()).toBe(1);
  expect(await prisma.auditLog.count()).toBe(0);
  expect((await runJobs(now, storage)).photosPurged).toBe(1);
  expect(await prisma.auditLog.count()).toBe(1);
});

test("stuck QUEUED messages become FAILED; fresh ones untouched", async () => {
  const t = await mk();
  const now = new Date("2026-12-05T00:00:00Z");
  const mkMsg = (queuedAt: Date) => prisma.outboundMessage.create({ data: { ticketId: t.id, toPhone: "60123456789", template: "x", params: [], status: "QUEUED", queuedAt } });
  const old = await mkMsg(new Date(now.getTime() - 16 * 60_000));
  const fresh = await mkMsg(new Date(now.getTime() - 5 * 60_000));
  expect((await runJobs(now, storage)).stuckMessages).toBe(1);
  expect(await prisma.outboundMessage.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({ status: "FAILED", error: STUCK_ERROR });
  expect((await prisma.outboundMessage.findUniqueOrThrow({ where: { id: fresh.id } })).status).toBe("QUEUED");
  expect(fake.calls).toHaveLength(0);
});

test("resent old FAILED message is not swept and ends SENT", async () => {
  const t = await mk();
  const now = new Date();
  const old = await prisma.outboundMessage.create({
    data: { ticketId: t.id, toPhone: "60123456789", template: "byfix_part_lewat", params: [t.number, "https://byfix.test/t/x"], status: "FAILED", error: "x", createdAt: new Date(now.getTime() - 3 * H), queuedAt: new Date(now.getTime() - 3 * H) },
  });
  const sent = await resendMessage(old.id);
  expect(sent.status).toBe("SENT");
  expect((await runJobs(now, storage)).stuckMessages).toBe(0);
  expect((await prisma.outboundMessage.findUniqueOrThrow({ where: { id: old.id } })).status).toBe("SENT");
  expect((await prisma.outboundMessage.findUniqueOrThrow({ where: { id: old.id } })).queuedAt.getTime()).toBeGreaterThan(now.getTime() - 60_000);
});

test("fresh quote does not trigger an early reminder because of an older undecided quote", async () => {
  const t = await mk({ status: "MENUNGGU_KELULUSAN" });
  await prisma.quote.create({ data: { ticketId: t.id, token: "old", items: [], extraSen: 1, mediaKeys: [], sentAt: T0 } });
  const now = new Date(T0.getTime() + 30 * H);
  await prisma.quote.create({ data: { ticketId: t.id, token: "new", items: [], extraSen: 2, mediaKeys: [], sentAt: new Date(now.getTime() - H) } });
  expect((await runJobs(now, storage)).quoteReminders).toBe(0);
  expect(fake.calls).toHaveLength(0);
  expect((await runJobs(new Date(now.getTime() + 23 * H), storage)).quoteReminders).toBe(1);
  expect(fake.calls[0].params[1]).toContain("/q/new?");
});

test("superseded old quote never re-selects the ticket", async () => {
  const t = await mk({ status: "MENUNGGU_KELULUSAN" });
  await prisma.quote.create({ data: { ticketId: t.id, token: "old", items: [], extraSen: 1, mediaKeys: [], sentAt: T0 } });
  await prisma.quote.create({ data: { ticketId: t.id, token: "new", items: [], extraSen: 2, mediaKeys: [], sentAt: new Date(T0.getTime() + 2 * H) } });
  expect((await runJobs(new Date(T0.getTime() + 27 * H), storage)).quoteReminders).toBe(1);
  expect((await runJobs(new Date(T0.getTime() + 60 * H), storage)).quoteReminders).toBe(0);
  expect(fake.calls).toHaveLength(1);
});

test("reminder stays claimed when every send fails (no automatic retry)", async () => {
  const t = await mk({ status: "MENUNGGU_KELULUSAN" });
  await prisma.quote.create({ data: { ticketId: t.id, token: "q", items: [], extraSen: 1, mediaKeys: [], sentAt: T0 } });
  const orig = fake.sendTemplate.bind(fake);
  fake.sendTemplate = async () => { throw new Error("down"); };
  expect((await runJobs(new Date(T0.getTime() + 25 * H), storage)).quoteReminders).toBe(0);
  fake.sendTemplate = orig;
  expect((await runJobs(new Date(T0.getTime() + 26 * H), storage)).quoteReminders).toBe(0);
  expect(await prisma.outboundMessage.count({ where: { status: "FAILED" } })).toBe(1);
  expect((await prisma.quote.findFirstOrThrow()).remindedAt).not.toBeNull();
});

test("stale check-in drafts purged", async () => {
  await prisma.checkinDraft.create({ data: { token: "dtok", payload: { signatureKey: "sig/d.png" }, createdAt: new Date("2026-11-01T00:00:00Z") } });
  storage.objects.set("sig/d.png", { body: Buffer.from("x"), contentType: "image/png" });
  expect((await runJobs(new Date("2026-12-05T00:00:00Z"), storage)).draftsPurged).toBe(1);
  expect(storage.objects.has("sig/d.png")).toBe(false);
});

const post = (auth?: string) =>
  POST(new NextRequest("http://x/api/jobs", { method: "POST", headers: auth ? { authorization: auth } : {} }));

test("/api/jobs auth: fails closed and checks the bearer secret", async () => {
  const orig = process.env.JOBS_SECRET;
  try {
    process.env.JOBS_SECRET = "";
    expect((await post("Bearer ")).status).toBe(401);
    expect((await post()).status).toBe(401);
    process.env.JOBS_SECRET = "s3cret";
    expect((await post("Bearer x")).status).toBe(401);
    expect((await post()).status).toBe(401);
    const ok = await post("Bearer s3cret");
    expect(ok.status).toBe(200);
    expect(Object.keys(await ok.json()).sort()).toEqual(["anonymised", "draftsPurged", "otpPurged", "partsLate", "photosPurged", "quoteReminders", "stuckMessages"]);
  } finally {
    process.env.JOBS_SECRET = orig;
  }
});

test("OTP rows older than 24 h are deleted", async () => {
  const now = new Date("2026-12-09T12:00:00Z");
  await prisma.otpCode.createMany({
    data: [
      { phone: "60123456789", codeHash: "x", expiresAt: now, createdAt: new Date(now.getTime() - 25 * 3600_000) },
      { phone: "60123456789", codeHash: "y", expiresAt: now, createdAt: new Date(now.getTime() - 23 * 3600_000) },
    ],
  });
  const r = await runJobs(now, storage);
  expect(r.otpPurged).toBe(1);
  expect((await prisma.otpCode.findMany()).map((o) => o.codeHash)).toEqual(["y"]);
});
