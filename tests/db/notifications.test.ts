import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { createTicket, changeStatus, setTicketEventHandler } from "@/server/tickets";
import { createQuote, recordPayment, verifyQuotePhone } from "@/server/quotes";
import { notifyTicketEvent, resendMessage, notifyPartsLate, notifyQuoteReminder } from "@/server/notifications";
import { FakeWhatsAppClient, CloudApiClient, setWhatsAppClient } from "@/server/whatsapp/client";
import { WhatsAppOtpSender } from "@/server/whatsapp/otp-sender";
import { getTimeline } from "@/server/board";
import { resetDb, makeStaff, validInput, addPhotos, addQcChecklist } from "./helpers";

const fake = new FakeWhatsAppClient();
let counterId: string;
let techId: string;
const origReview = process.env.GOOGLE_REVIEW_URL;
const origBase = process.env.PUBLIC_BASE_URL;

beforeEach(async () => {
  await resetDb();
  fake.reset();
  setWhatsAppClient(fake);
  setTicketEventHandler(undefined);
  process.env.PUBLIC_BASE_URL = "https://byfix.test";
  process.env.GOOGLE_REVIEW_URL = "https://g.page/r/byfix/review";
  counterId = (await makeStaff("counter1")).id;
  techId = (await prisma.staff.create({ data: { name: "t1", username: "t1", passwordHash: "x", roles: ["TECHNICIAN"] } })).id;
});
afterAll(async () => {
  setWhatsAppClient(null);
  process.env.GOOGLE_REVIEW_URL = origReview;
  process.env.PUBLIC_BASE_URL = origBase;
  await prisma.$disconnect();
});

const messagesFor = (ticketId: string) => prisma.outboundMessage.findMany({ where: { ticketId }, orderBy: { createdAt: "asc" } });

async function mk(extra: Partial<typeof validInput> = {}) {
  const t = await createTicket({ ...validInput, assignedTechId: techId, agreedSen: 25000, ...extra }, counterId);
  fake.reset();
  await prisma.outboundMessage.deleteMany();
  return t;
}

async function toSiap(id: string, version: number) {
  let cur = await changeStatus(id, "DIAGNOSIS", techId, version);
  cur = await changeStatus(id, "SEDANG_BAIKI", techId, cur.version);
  cur = await changeStatus(id, "QC", techId, cur.version);
  await addPhotos(id, "AFTER");
  await addQcChecklist(id);
  return changeStatus(id, "SIAP_DIAMBIL", techId, cur.version);
}

test("ticket creation sends byfix_diterima with status link", async () => {
  const t = await createTicket(validInput, counterId);
  expect(fake.calls).toHaveLength(1);
  expect(fake.calls[0].name).toBe("byfix_diterima");
  expect(fake.calls[0].params[0]).toBe("Ali");
  expect(fake.calls[0].params[1]).toBe(t.number);
  expect(fake.calls[0].params[4]).toBe(`https://byfix.test/t/${t.statusToken}`);
});

test("DIAGNOSIS sends nothing", async () => {
  const t = await mk();
  expect(await notifyTicketEvent(t.id, { kind: "STATUS", to: "DIAGNOSIS" })).toHaveLength(0);
  expect(fake.calls).toHaveLength(0);
});

test("SIAP goes to primary and alternate", async () => {
  const t = await mk({ altPhone: "013-999 8888" });
  const cur = await toSiap(t.id, t.version);
  expect(cur.status).toBe("SIAP_DIAMBIL");
  const msgs = await messagesFor(t.id);
  expect(msgs.map((m) => m.toPhone).sort()).toEqual(["60123456789", "60139998888"]);
  expect(msgs.every((m) => m.status === "SENT" && m.waMessageId)).toBe(true);
  expect(fake.calls.every((c) => c.name === "byfix_siap")).toBe(true);
  expect(fake.calls[0].params[2]).toBe("RM 250.00");
});

test("failure recorded, status change still succeeds, resend works", async () => {
  const t = await mk();
  let cur = await changeStatus(t.id, "DIAGNOSIS", techId, t.version);
  cur = await changeStatus(t.id, "SEDANG_BAIKI", techId, cur.version);
  cur = await changeStatus(t.id, "QC", techId, cur.version);
  await addPhotos(t.id, "AFTER");
  await addQcChecklist(t.id);
  fake.failNext("invalid number");
  const done = await changeStatus(t.id, "SIAP_DIAMBIL", techId, cur.version);
  expect(done.status).toBe("SIAP_DIAMBIL");
  const failed = (await messagesFor(t.id)).find((m) => m.status === "FAILED");
  expect(failed?.error).toBe("invalid number");

  const again = await resendMessage(failed!.id);
  expect(again.status).toBe("SENT");
  expect(again.id).toBe(failed!.id);
  expect(fake.calls).toHaveLength(1);
  await expect(resendMessage(failed!.id)).rejects.toThrow(/gagal/);
});

test("TIDAK_DAPAT_DIBAIKI tells primary and alternate to collect and states the diagnosis fee", async () => {
  const t = await mk({ altPhone: "013-999 8888" });
  const d = await changeStatus(t.id, "DIAGNOSIS", techId, t.version);
  fake.reset();
  await changeStatus(t.id, "TIDAK_DAPAT_DIBAIKI", techId, d.version);
  expect(fake.calls.map((c) => c.name)).toEqual(["byfix_tidak_dapat", "byfix_tidak_dapat"]);
  expect(fake.calls.map((c) => c.to).sort()).toEqual(["60123456789", "60139998888"]);
  expect(fake.calls[0].params).toEqual([t.number, "Apple iPhone 12", "RM 20.00", `https://byfix.test/t/${t.statusToken}`]);
});

test("notify does not throw when the send fails", async () => {
  const t = await mk();
  fake.failNext("boom");
  const msgs = await notifyTicketEvent(t.id, { kind: "PARTS_LATE" });
  expect(msgs).toHaveLength(1);
  expect(msgs[0].status).toBe("FAILED");
});

test("selesai message includes review link, total and warranty", async () => {
  const t = await mk();
  const siap = await toSiap(t.id, t.version);
  expect(siap.status).toBe("SIAP_DIAMBIL");
  fake.reset();
  // Recording the payment closes the ticket and sends byfix_selesai (final review I1).
  await recordPayment(t.id, counterId, { method: "TUNAI", amountSen: 25000, testedInFrontOfCustomer: true });
  const c = fake.calls.find((x) => x.name === "byfix_selesai")!;
  expect(c.params[1]).toBe("RM 250.00");
  expect(c.params).toContain("https://g.page/r/byfix/review");
  expect(c.params[2]).not.toBe("-");
});

test("counter payment sends exactly one byfix_selesai per recipient", async () => {
  const t = await mk({ altPhone: "013-999 8888" });
  await toSiap(t.id, t.version);
  fake.reset();
  await recordPayment(t.id, counterId, { method: "TUNAI", amountSen: 25000, testedInFrontOfCustomer: true });
  const sel = fake.calls.filter((x) => x.name === "byfix_selesai");
  expect(sel.map((x) => x.to).sort()).toEqual(["60123456789", "60139998888"]);
  expect(fake.calls).toHaveLength(2);
});

test("empty GOOGLE_REVIEW_URL: byfix_selesai is refused (FAILED, logged), never sent; resend works once set (R20)", async () => {
  process.env.GOOGLE_REVIEW_URL = "";
  const t = await mk();
  const msgs = await notifyTicketEvent(t.id, { kind: "STATUS", to: "SELESAI" });
  expect(msgs).toHaveLength(1);
  expect(msgs[0]).toMatchObject({ status: "FAILED", error: "GOOGLE_REVIEW_URL belum ditetapkan; mesej Selesai tidak dihantar" });
  expect(fake.calls).toHaveLength(0);
  expect((await getTimeline(t.id)).some((i) => i.failed && i.messageId === msgs[0].id)).toBe(true);
  process.env.GOOGLE_REVIEW_URL = "https://g.page/r/byfix/review";
  const again = await resendMessage(msgs[0].id);
  expect(again.status).toBe("SENT");
  expect(fake.calls[0].params[4]).toBe("https://g.page/r/byfix/review");
});

test("quote sent: each recipient gets a link signed for their own phone, once", async () => {
  const t = await mk({ altPhone: "013-999 8888", autoApproveLimitSen: 1000 });
  const cur = await changeStatus(t.id, "DIAGNOSIS", techId, t.version);
  expect(cur.status).toBe("DIAGNOSIS");
  fake.reset();
  await prisma.outboundMessage.deleteMany();
  const q = await createQuote(t.id, techId, { items: [{ label: "Bateri", priceSen: 8000 }], mediaKeys: [] });
  expect(fake.calls).toHaveLength(2);
  expect(fake.calls.every((c) => c.name === "byfix_kelulusan")).toBe(true);
  for (const c of fake.calls) {
    expect(c.params[2]).toBe("RM 330.00");
    const url = new URL(c.params[3]);
    expect(url.pathname).toBe(`/q/${q.token}`);
    expect(verifyQuotePhone(q.token, url.searchParams.get("n"))).toBe(c.to);
  }
});

test("auto-approved extra informs primary and alternate with byfix_tambahan_auto", async () => {
  const t = await mk({ altPhone: "013-999 8888", autoApproveLimitSen: 5000 });
  await changeStatus(t.id, "DIAGNOSIS", techId, t.version);
  fake.reset();
  const q = await createQuote(t.id, techId, { items: [{ label: "Bateri\nkembung", priceSen: 3000 }], mediaKeys: [] });
  expect(q.autoApproved).toBe(true);
  expect(fake.calls.map((c) => c.name)).toEqual(["byfix_tambahan_auto", "byfix_tambahan_auto"]);
  expect(fake.calls.map((c) => c.to).sort()).toEqual(["60123456789", "60139998888"]);
  expect(fake.calls[0].params).toEqual([t.number, "Bateri kembung", "RM 30.00", "RM 280.00", `https://byfix.test/t/${t.statusToken}`]);
});

test("quote reminder sends once and marks remindedAt", async () => {
  const t = await mk({ autoApproveLimitSen: 1000 });
  await changeStatus(t.id, "DIAGNOSIS", techId, t.version);
  setTicketEventHandler(null);
  const q = await createQuote(t.id, techId, { items: [{ label: "Bateri", priceSen: 8000 }], mediaKeys: [] });
  expect(fake.calls).toHaveLength(0);
  expect(await notifyQuoteReminder(t.id)).toHaveLength(1);
  expect(fake.calls[0].name).toBe("byfix_kelulusan_ingat");
  expect((await prisma.quote.findUniqueOrThrow({ where: { id: q.id } })).remindedAt).not.toBeNull();
  expect(await notifyQuoteReminder(t.id)).toHaveLength(0);
});

test("parts late", async () => {
  const t = await mk();
  await notifyPartsLate(t.id);
  expect(fake.calls[0].name).toBe("byfix_part_lewat");
});

test("WhatsAppOtpSender uses byfix_kod and stores nothing", async () => {
  await new WhatsAppOtpSender(fake).sendCode("60123456789", "123456");
  expect(fake.calls[0]).toEqual({ to: "60123456789", name: "byfix_kod", params: ["123456"] });
  expect(await prisma.outboundMessage.count()).toBe(0);
});

test("CloudApiClient posts to Graph API and surfaces errors without the token", async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const ok = new CloudApiClient("999", "SECRET", (async (url: string, init: RequestInit) => {
    seen = { url, init };
    return new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 });
  }) as unknown as typeof fetch);
  expect(await ok.sendTemplate("60123456789", "byfix_kod", "ms", ["123456"])).toEqual({ id: "wamid.1" });
  expect(seen!.url).toMatch(/\/999\/messages$/);
  const body = JSON.parse(seen!.init.body as string);
  expect(body.template.components).toHaveLength(2);
  const bad = new CloudApiClient("999", "SECRET", (async () => new Response(JSON.stringify({ error: { message: "invalid number" } }), { status: 400 })) as unknown as typeof fetch);
  await expect(bad.sendText("1", "x")).rejects.toThrow("invalid number");
});
