import { test, expect, beforeEach, afterAll } from "vitest";
import type { Incident } from "@prisma/client";
import { prisma } from "@/server/db";
import { createTicket, setTicketEventHandler } from "@/server/tickets";
import { recordConsent, hasMarketingConsent } from "@/server/consent";
import { handleInbound, STOP_REPLY_TEXT } from "@/server/inbox";
import { anonymiseInactive, consentStats, createDataRequest, createIncident, exportCustomerData, incidentDeadlines, updateIncident } from "@/server/pdpa";
import { runJobs } from "@/server/jobs";
import { globalSearch, listCustomers } from "@/server/crm";
import { FakeStorage } from "@/server/storage";
import { FakeWhatsAppClient, setWhatsAppClient } from "@/server/whatsapp/client";
import { resetDb, makeStaff, validInput, addPhotos } from "./helpers";

const fake = new FakeWhatsAppClient();
const storage = new FakeStorage();
const PHONE = "60123456789";
const mon = new Date("2026-12-07T12:00:00+08:00");
const fri = new Date("2026-12-11T15:00:00+08:00");
let ownerId: string;
let socialId: string;
let counterId: string;
let custId: string;

async function mkStaff(username: string, roles: ("OWNER" | "SOCIAL_ADMIN" | "COUNTER")[]) {
  return prisma.staff.create({ data: { name: username, username, passwordHash: "x", roles } });
}
const auditCount = (staffId: string, action: string) => prisma.auditLog.count({ where: { staffId, action } });

beforeEach(async () => {
  await resetDb();
  fake.reset();
  storage.objects.clear();
  setWhatsAppClient(fake);
  setTicketEventHandler(undefined);
  process.env.PUBLIC_BASE_URL = "https://byfix.test";
  ownerId = (await mkStaff("owner1", ["OWNER"])).id;
  socialId = (await mkStaff("social1", ["SOCIAL_ADMIN"])).id;
  counterId = (await makeStaff("counter1")).id;
  const t = await createTicket(validInput, counterId);
  custId = t.customerId;
  await prisma.ticket.update({ where: { id: t.id }, data: { status: "SELESAI", paymentSen: 33000, altPhone: "60198765432", altRelation: "Isteri", createdAt: new Date("2023-01-10T00:00:00Z") } });
  await prisma.customer.update({ where: { id: custId }, data: { email: "ali@example.com", address: "Jalan 1", tags: ["VIP"], createdAt: new Date("2023-01-10T00:00:00Z") } });
  await prisma.statusEvent.deleteMany();
  await prisma.outboundMessage.deleteMany();
  fake.reset();
});
afterAll(async () => {
  setWhatsAppClient(null);
  await prisma.$disconnect();
});

test("marketing consent defaults off, latest record wins, STOP withdraws and replies once", async () => {
  expect(await hasMarketingConsent(custId)).toBe(false);
  await recordConsent(custId, "MARKETING", true, "CHECKIN");
  expect(await hasMarketingConsent(custId)).toBe(true);
  const r = await handleInbound(PHONE, "  Stop ", mon, "wa1");
  expect(r.autoReplied).toBe(false);
  expect(await hasMarketingConsent(custId)).toBe(false);
  const last = await prisma.consent.findFirstOrThrow({ orderBy: { at: "desc" } });
  expect([last.kind, last.granted, last.source]).toEqual(["MARKETING", false, "WHATSAPP_STOP"]);
  expect(fake.texts.map((t) => t.body)).toEqual([STOP_REPLY_TEXT]);
  // Meta retry: no second reply.
  await handleInbound(PHONE, "STOP", mon, "wa1");
  expect(fake.texts).toHaveLength(1);
  // message stored
  expect(await prisma.inboxMessage.count({ where: { direction: "IN" } })).toBe(1);
});

test("other keywords withdraw; ordinary text does not", async () => {
  await recordConsent(custId, "MARKETING", true, "CHECKIN");
  await handleInbound(PHONE, "stop promosi?", mon);
  expect(await hasMarketingConsent(custId)).toBe(true);
  await handleInbound(PHONE, "berhenti", mon);
  expect(await hasMarketingConsent(custId)).toBe(false);
  await recordConsent(custId, "MARKETING", true, "STAFF");
  await handleInbound(PHONE, "UNSUBSCRIBE", mon);
  expect(await hasMarketingConsent(custId)).toBe(false);
});

test("export excludes secrets, is audited, and social admin cannot export", async () => {
  const { json, pdf } = await exportCustomerData(custId, ownerId);
  const s = JSON.stringify(json);
  expect(s).not.toContain("v1.");
  expect(s).not.toContain("secretSealed");
  expect(s).toContain("ali@example.com");
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  expect(await auditCount(ownerId, "customer.export")).toBe(1);
  await expect(exportCustomerData(custId, socialId)).rejects.toThrow("Tiada akses");
  await expect(exportCustomerData(custId, counterId)).rejects.toThrow("Tiada akses");
  expect(await prisma.auditLog.count({ where: { action: "customer.export" } })).toBe(1);
});

test("anonymise after 3 years inactive keeps amounts, clears PII, photos and inbox", async () => {
  const t = await prisma.ticket.findFirstOrThrow({ where: { customerId: custId } });
  await addPhotos(t.id, "BEFORE");
  await storage.put("BEFORE-0", Buffer.from("x"), "image/jpeg");
  await handleInbound(PHONE, "hai fon saya", new Date("2023-02-01T00:00:00Z"));
  await prisma.checkinDraft.create({ data: { token: "d1", payload: { phone: PHONE, name: "Ali" } } });
  expect(await anonymiseInactive(new Date("2026-01-15T00:00:00Z"), storage)).toBe(0); // inbound message 2023-02-01 is still inside 3 years
  expect(await anonymiseInactive(new Date("2026-02-02T00:00:00Z"), storage)).toBe(1);
  const cu = await prisma.customer.findUniqueOrThrow({ where: { id: custId } });
  expect([cu.name, cu.email, cu.address, cu.tags, cu.phone]).toEqual(["Dianonimkan", null, null, [], `anon-${custId}`]);
  expect(cu.anonymisedAt).not.toBeNull();
  const tk = await prisma.ticket.findFirstOrThrow({ where: { customerId: custId }, include: { photos: true } });
  expect([tk.paymentSen, tk.altPhone, tk.altRelation, tk.photos.length]).toEqual([33000, null, null, 0]);
  expect(tk.number).toMatch(/^R-/);
  expect(storage.objects.has("BEFORE-0")).toBe(false);
  const bodies = (await prisma.inboxMessage.findMany()).map((m) => m.body);
  expect(bodies.length).toBeGreaterThan(0);
  expect(bodies.every((b) => b === "[dipadam]")).toBe(true);
  expect(await prisma.checkinDraft.count()).toBe(0);
  expect(await anonymiseInactive(new Date("2027-01-01T00:00:00Z"), storage)).toBe(0); // idempotent
});

test("anonymise skips active tickets, recent activity and failed photo deletes", async () => {
  const now = new Date("2027-06-01T00:00:00Z");
  await prisma.ticket.updateMany({ where: { customerId: custId }, data: { status: "SEDANG_BAIKI" } });
  expect(await anonymiseInactive(now, storage)).toBe(0);
  await prisma.ticket.updateMany({ where: { customerId: custId }, data: { status: "SELESAI" } });
  await handleInbound(PHONE, "hi", new Date("2025-01-01T00:00:00Z"));
  expect(await anonymiseInactive(now, storage)).toBe(0);
  await prisma.inboxMessage.deleteMany();
  const t = await prisma.ticket.findFirstOrThrow({ where: { customerId: custId } });
  await addPhotos(t.id, "BEFORE", 1);
  const failing = { ...storage, delete: async () => { throw new Error("s3 down"); } } as unknown as FakeStorage;
  expect(await anonymiseInactive(now, failing)).toBe(0);
  expect((await prisma.customer.findUniqueOrThrow({ where: { id: custId } })).anonymisedAt).toBeNull();
  expect(await anonymiseInactive(now, storage)).toBe(1);
});

test("runJobs reports anonymised and anonymised customers leave search and list", async () => {
  expect(await globalSearch("Ali", { includeTickets: true }).then((r) => r.customers.length)).toBe(1);
  const r = await runJobs(new Date("2027-06-01T00:00:00Z"), storage);
  expect(r.anonymised).toBe(1);
  expect((await globalSearch("Dianonimkan", { includeTickets: true })).customers).toHaveLength(0);
  expect((await globalSearch(PHONE, { includeTickets: true })).customers).toHaveLength(0);
  expect(await listCustomers({})).toHaveLength(0);
});

test("incident deadlines", () => {
  const d = incidentDeadlines({ discoveredAt: new Date("2026-12-08T10:00:00+08:00"), commissionerNotifiedAt: new Date("2026-12-09T10:00:00+08:00") } as Incident);
  expect(d.commissionerBy.toISOString()).toBe(new Date("2026-12-11T10:00:00+08:00").toISOString());
  expect(d.subjectsBy!.toISOString()).toBe(new Date("2026-12-16T10:00:00+08:00").toISOString());
  expect(incidentDeadlines({ discoveredAt: new Date("2026-12-08T10:00:00+08:00"), commissionerNotifiedAt: null }).subjectsBy).toBeNull();
});

test("incidents, data requests and consent stats", async () => {
  const i = await createIncident(ownerId, { discoveredAt: fri, description: "Fon staf hilang", affectedCount: 3, significantHarm: true });
  await updateIncident(ownerId, i.id, { commissionerNotifiedAt: fri });
  expect((await prisma.incident.findUniqueOrThrow({ where: { id: i.id } })).commissionerNotifiedAt).toEqual(fri);
  await expect(createIncident(ownerId, { discoveredAt: fri, description: " ", affectedCount: 0, significantHarm: false })).rejects.toThrow();
  await createDataRequest(ownerId, { customerId: custId, kind: "ACCESS", receivedAt: fri });
  expect(await prisma.dataRequest.count()).toBe(1);
  expect(await consentStats()).toEqual({ granted: 0, notGranted: 1 });
  await recordConsent(custId, "MARKETING", true, "CHECKIN");
  expect(await consentStats()).toEqual({ granted: 1, notGranted: 0 });
});
