import { test, expect, beforeEach, afterAll, vi } from "vitest";
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "@/server/db";
import { createTicket } from "@/server/tickets";
import { assignConversation, handleInbound, replyInConversation, applyDeliveryStatus, ensureConversation, sendTicketTemplateInConversation, markConversationRead, totalUnread } from "@/server/inbox";
import { FakeWhatsAppClient, setWhatsAppClient } from "@/server/whatsapp/client";
import { GET, POST } from "@/app/api/whatsapp/webhook/route";
import { resetDb, makeStaff, validInput } from "./helpers";

const fake = new FakeWhatsAppClient();
const PHONE = "60123456789";
const SECRET = "test-app-secret";
const fri = new Date("2026-12-11T15:00:00+08:00");
const mon = new Date("2026-12-07T12:00:00+08:00");
const origEnv = { b: process.env.PUBLIC_BASE_URL, s: process.env.WA_APP_SECRET, v: process.env.WA_VERIFY_TOKEN };

beforeEach(async () => {
  await resetDb();
  fake.reset();
  setWhatsAppClient(fake);
  process.env.PUBLIC_BASE_URL = "https://byfix.test";
  process.env.WA_APP_SECRET = SECRET;
  process.env.WA_VERIFY_TOKEN = "verify-me";
});
afterAll(async () => {
  setWhatsAppClient(null);
  process.env.PUBLIC_BASE_URL = origEnv.b;
  process.env.WA_APP_SECRET = origEnv.s;
  process.env.WA_VERIFY_TOKEN = origEnv.v;
  await prisma.$disconnect();
});

const sign = (raw: string, secret = SECRET) => "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
function postWebhook(payload: unknown, sig?: string, raw = JSON.stringify(payload)) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (sig !== undefined) headers["x-hub-signature-256"] = sig;
  return POST(new NextRequest("http://localhost/api/whatsapp/webhook", { method: "POST", headers, body: raw }));
}
const inboundPayload = (id: string, over: Record<string, unknown> = {}, ts = Math.floor(mon.getTime() / 1000)) => ({
  entry: [{ changes: [{ value: { messages: [{ id, from: PHONE, timestamp: String(ts), type: "text", text: { body: "hai" }, ...over }] } }] }],
});
const conv = () => prisma.conversation.findUniqueOrThrow({ where: { phone: PHONE } });

async function mkTicket() {
  const staff = await makeStaff("counter1");
  const tech = await prisma.staff.create({ data: { name: "t1", username: "t1", passwordHash: "x", roles: ["TECHNICIAN"] } });
  return createTicket({ ...validInput, assignedTechId: tech.id, agreedSen: 25000 }, staff.id);
}

test("bad signature rejected, good one accepted", async () => {
  const p = inboundPayload("wamid.A");
  expect((await postWebhook(p, "sha256=bad")).status).toBe(401);
  expect((await postWebhook(p)).status).toBe(401);
  expect((await postWebhook(p, sign(JSON.stringify(p), "other"))).status).toBe(401);
  expect(await prisma.inboxMessage.count()).toBe(0);
  expect((await postWebhook(p, sign(JSON.stringify(p)))).status).toBe(200);
  expect(await prisma.inboxMessage.count()).toBe(1);
});

test("fails closed when WA_APP_SECRET is empty", async () => {
  process.env.WA_APP_SECRET = "";
  const p = inboundPayload("wamid.A");
  expect((await postWebhook(p, sign(JSON.stringify(p), ""))).status).toBe(401);
  expect(await prisma.inboxMessage.count()).toBe(0);
});

test("body over 1 MB rejected", async () => {
  const raw = JSON.stringify({ pad: "x".repeat(1024 * 1024 + 10) });
  expect((await postWebhook({}, sign(raw), raw)).status).toBe(413);
});

test("GET verification", async () => {
  const url = (t: string) => new NextRequest(`http://localhost/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=1234`);
  const ok = GET(url("verify-me"));
  expect(ok.status).toBe(200);
  expect(await ok.text()).toBe("1234");
  expect(GET(url("nope")).status).toBe(403);
  process.env.WA_VERIFY_TOKEN = "";
  expect(GET(url("")).status).toBe(403);
});

test("webhook retry is idempotent: one message, unread 1", async () => {
  const p = inboundPayload("wamid.DUP");
  const sig = sign(JSON.stringify(p));
  await postWebhook(p, sig);
  await postWebhook(p, sig);
  expect(await prisma.inboxMessage.count()).toBe(1);
  expect((await conv()).unread).toBe(1);
});

test("non-text inbound stores a placeholder and links the customer", async () => {
  const t = await mkTicket();
  const p = inboundPayload("wamid.IMG", { type: "image", text: undefined });
  await postWebhook(p, sign(JSON.stringify(p)));
  const m = await prisma.inboxMessage.findFirstOrThrow();
  expect(m.body).toBe("[gambar]");
  expect(m.direction).toBe("IN");
  expect((await conv()).customerId).toBe(t.customerId);
});

test("status callbacks never downgrade", async () => {
  await prisma.outboundMessage.create({ data: { toPhone: PHONE, template: "x", params: [], status: "SENT", waMessageId: "wamid.S" } });
  const status = (s: string) => ({ entry: [{ changes: [{ value: { statuses: [{ id: "wamid.S", status: s }] } }] }] });
  const cur = async () => (await prisma.outboundMessage.findFirstOrThrow()).status;
  for (const [s, want] of [["delivered", "DELIVERED"], ["read", "READ"], ["sent", "READ"], ["delivered", "READ"], ["failed", "READ"]] as const) {
    const p = status(s);
    expect((await postWebhook(p, sign(JSON.stringify(p)))).status).toBe(200);
    expect(await cur()).toBe(want);
  }
  await prisma.outboundMessage.updateMany({ data: { status: "SENT" } });
  await applyDeliveryStatus("wamid.S", "FAILED");
  expect(await cur()).toBe("FAILED");
});

test("Friday auto-reply includes active ticket status, once per 12h", async () => {
  const t = await mkTicket();
  expect((await handleInbound(PHONE, "status fon saya?", fri)).autoReplied).toBe(true);
  const body = fake.texts.at(-1)!.body;
  expect(fake.texts.at(-1)!.to).toBe(PHONE);
  expect(body).toContain("Terima kasih kerana menghubungi Byfix. Kedai kini tutup dan kami akan membalas pada waktu operasi.");
  expect(body).toContain(`Status ${t.number}: Diterima — https://byfix.test/t/${t.statusToken}`);
  expect((await handleInbound(PHONE, "hello?", new Date(fri.getTime() + 3600e3))).autoReplied).toBe(false);
  expect(fake.texts).toHaveLength(1);
  // recorded as OUT message + OutboundMessage
  expect(await prisma.inboxMessage.count({ where: { direction: "OUT" } })).toBe(1);
  expect(await prisma.outboundMessage.count({ where: { status: "SENT", template: "auto_reply_tutup" } })).toBe(1);
  // after 12h it may reply again
  expect((await handleInbound(PHONE, "lagi", new Date(fri.getTime() + 13 * 3600e3))).autoReplied).toBe(true);
});

test("two simultaneous inbound messages auto-reply once", async () => {
  const rs = await Promise.all([handleInbound(PHONE, "a", fri, "w1"), handleInbound(PHONE, "b", fri, "w2")]);
  expect(rs.filter((r) => r.autoReplied)).toHaveLength(1);
  expect(fake.texts).toHaveLength(1);
  expect((await conv()).unread).toBe(2);
});

test("auto-reply failure is recorded, not thrown, and releases the guard", async () => {
  fake.failNext("boom");
  expect((await handleInbound(PHONE, "hi", fri)).autoReplied).toBe(false);
  expect(await prisma.outboundMessage.count({ where: { status: "FAILED" } })).toBe(1);
  expect(await prisma.inboxMessage.count({ where: { direction: "IN" } })).toBe(1);
  expect((await handleInbound(PHONE, "hi?", new Date(fri.getTime() + 60e3))).autoReplied).toBe(true);
});

test("no auto-reply when open", async () => {
  expect((await handleInbound(PHONE, "hi", mon)).autoReplied).toBe(false);
  expect(fake.texts).toHaveLength(0);
  const c = await conv();
  expect(c.unread).toBe(1);
  expect(c.lastInboundAt).toEqual(mon);
});

test("assignment conflict, force, and release of unread", async () => {
  const siti = await prisma.staff.create({ data: { id: "siti", name: "Siti", username: "siti", passwordHash: "x", roles: ["SOCIAL_ADMIN"] } });
  const mgr = await prisma.staff.create({ data: { id: "mgr", name: "Mgr", username: "mgr", passwordHash: "x", roles: ["MANAGER"] } });
  await handleInbound(PHONE, "hi", mon);
  const c = await conv();
  await assignConversation(c.id, siti.id);
  await assignConversation(c.id, siti.id); // idempotent for same staff
  await expect(assignConversation(c.id, mgr.id)).rejects.toThrow("Sedang dijawab oleh Siti");
  await assignConversation(c.id, mgr.id, { force: true });
  expect((await conv()).assignedStaffId).toBe(mgr.id);
  expect(await totalUnread()).toBe(1);
  await markConversationRead(c.id);
  expect(await totalUnread()).toBe(0);
});

test("24h window enforced; reply sends text and records OUT", async () => {
  const s = await makeStaff("s1");
  await handleInbound(PHONE, "hi", new Date());
  const c = await conv();
  const m = await replyInConversation(c.id, s.id, "  Salam  ");
  expect(m.body).toBe("Salam");
  expect(fake.texts.at(-1)).toEqual({ to: PHONE, body: "Salam" });
  expect((await conv()).assignedStaffId).toBe(s.id);
  await prisma.conversation.update({ where: { id: c.id }, data: { lastInboundAt: new Date(Date.now() - 25 * 3600e3) } });
  await expect(replyInConversation(c.id, s.id, "x")).rejects.toThrow("Lebih 24 jam — hanya mesej templat dibenarkan");
  await expect(replyInConversation(c.id, s.id, "   ")).rejects.toThrow();
  const fresh = await ensureConversation("012-345 6789");
  expect(fresh.id).toBe(c.id);
});

test("logs never contain message bodies or full phones", async () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  fake.failNext("rahsia-kandungan");
  await handleInbound(PHONE, "isi-mesej-sulit", fri);
  const logged = spy.mock.calls.flat().join(" ");
  spy.mockRestore();
  expect(logged).not.toContain("isi-mesej-sulit");
  expect(logged).not.toContain(PHONE);
});

test("template fallback reaches only the conversation phone, never the alternate number", async () => {
  const staff = await makeStaff("counter1");
  const tech = await prisma.staff.create({ data: { name: "t1", username: "t1", passwordHash: "x", roles: ["TECHNICIAN"] } });
  const t = await createTicket({ ...validInput, assignedTechId: tech.id, agreedSen: 25000, altPhone: "0187654321" }, staff.id);
  const alt = (await prisma.ticket.findUniqueOrThrow({ where: { id: t.id } })).altPhone!;
  expect(alt).not.toBe(PHONE);
  fake.reset();
  await prisma.outboundMessage.deleteMany();
  const c = await ensureConversation(PHONE);
  await sendTicketTemplateInConversation(c.id, staff.id, t.id);
  expect(fake.calls.map((x) => x.to)).toEqual([PHONE]);
  expect(await prisma.outboundMessage.count({ where: { toPhone: alt } })).toBe(0);
});

test("duplicate delivery retry still sets lastInboundAt and auto-replies", async () => {
  const c = await ensureConversation(PHONE);
  // first attempt died right after the insert
  await prisma.inboxMessage.create({ data: { conversationId: c.id, direction: "IN", body: "hai", waMessageId: "wamid.PART", at: fri } });
  const r = await handleInbound(PHONE, "hai", fri, "wamid.PART");
  expect(r.duplicate).toBe(true);
  expect(r.autoReplied).toBe(true);
  expect((await conv()).lastInboundAt).toEqual(fri);
  // a further retry changes nothing
  expect((await handleInbound(PHONE, "hai", fri, "wamid.PART")).autoReplied).toBe(false);
  expect(fake.texts).toHaveLength(1);
  expect(await prisma.inboxMessage.count({ where: { direction: "IN" } })).toBe(1);
});

test("DB failure after a successful auto-reply send keeps the guard", async () => {
  const c = await ensureConversation(PHONE);
  await prisma.inboxMessage.create({ data: { conversationId: c.id, direction: "IN", body: "x", waMessageId: "wamid.CLASH", at: mon } });
  setWhatsAppClient({ sendText: async () => ({ id: "wamid.CLASH" }), sendTemplate: async () => ({ id: "t" }) });
  expect((await handleInbound(PHONE, "hi", fri)).autoReplied).toBe(false);
  expect((await conv()).lastAutoReplyAt).not.toBeNull();
  setWhatsAppClient(fake);
  expect((await handleInbound(PHONE, "hi?", new Date(fri.getTime() + 60e3))).autoReplied).toBe(false);
  expect(fake.texts).toHaveLength(0);
});

test("reply is blocked when assigned to someone else unless forced; replying assigns", async () => {
  const siti = await prisma.staff.create({ data: { id: "siti", name: "Siti", username: "siti", passwordHash: "x", roles: ["SOCIAL_ADMIN"] } });
  const mgr = await prisma.staff.create({ data: { id: "mgr", name: "Mgr", username: "mgr", passwordHash: "x", roles: ["MANAGER"] } });
  await handleInbound(PHONE, "hi", new Date());
  const c = await conv();
  await replyInConversation(c.id, siti.id, "satu");
  expect((await conv()).assignedStaffId).toBe(siti.id);
  await expect(replyInConversation(c.id, mgr.id, "dua")).rejects.toThrow("Sedang dijawab oleh Siti");
  expect(fake.texts.some((x) => x.body === "dua")).toBe(false);
  await replyInConversation(c.id, mgr.id, "dua", { force: true });
  expect((await conv()).assignedStaffId).toBe(mgr.id);
});

test("conversation resolves customer by phone when customerId is stale", async () => {
  const c = await ensureConversation(PHONE);
  const t = await mkTicket();
  expect((await conv()).customerId).toBeNull();
  const found = await prisma.customer.findFirst({ where: c.customerId ? { id: c.customerId } : { phone: c.phone } });
  expect(found?.id).toBe(t.customerId);
});
