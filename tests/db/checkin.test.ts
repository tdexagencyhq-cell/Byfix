import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { FakeStorage } from "@/server/storage";
import { submitDraft, confirmCheckin, draftView, listOpenDrafts, type ConfirmInput } from "@/server/checkin";
import { findOrCreateCustomer } from "@/server/customers";
import { createTicket } from "@/server/tickets";
import { NOTICE_VERSION } from "@/content/notis-privasi";
import { resetDb, makeStaff, validInput } from "./helpers";

const storage = new FakeStorage();
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const form = {
  phone: "012-345 6789", name: "Ali Bin Abu", source: "TT", brand: "Apple", model: "iPhone 13",
  problems: ["Skrin pecah"], wasWet: "TIDAK", passwordMode: "TIDAK_BERI",
  consentService: true, consentMarketing: true, termsAccepted: true, hasSignature: true,
};
const confirmInput = (over: Partial<ConfirmInput> = {}): ConfirmInput => ({
  warrantyMonths: 3, etaDone: new Date("2026-12-12T10:00:00Z"), depositSen: 5000, depositMethod: "Tunai",
  imei: "356938035643809", checklist: Object.fromEntries(["Skrin", "Butang", "Kamera depan", "Kamera belakang", "Face ID/Cap jari", "Speaker", "Mic", "Port cas", "Badan/rangka"].map((k) => [k, "OK"])),
  beforePhotoKeys: ["a", "b", "c"], ...over,
});

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

test("queue numbers count up per day; signature stored via storage; secret sealed", async () => {
  const a = await submitDraft({ form: { ...form, passwordMode: "PIN" }, signaturePng: PNG, secret: { kind: "PIN", value: "7391" } }, { storage });
  const b = await submitDraft({ form, signaturePng: PNG, secret: null }, { storage });
  expect([a.queueNo, b.queueNo]).toEqual(["A001", "A002"]);
  const row = await prisma.checkinDraft.findUniqueOrThrow({ where: { id: a.draftId } });
  const p = row.payload as Record<string, unknown>;
  expect(String(p.signatureKey)).toMatch(/^signature\/\d{4}\/\d{2}\/[0-9a-f-]+\.png$/);
  expect(storage.objects.has(String(p.signatureKey))).toBe(true);
  expect(JSON.stringify(row.payload)).not.toContain("7391");
  expect(p.noticeVersion).toBe(NOTICE_VERSION);
  expect(p.consentMarketing).toBe(true);
});

test("submit rejects missing service consent and missing source for new customer", async () => {
  await expect(submitDraft({ form: { ...form, consentService: false }, signaturePng: PNG, secret: null }, { storage })).rejects.toThrow();
  await expect(submitDraft({ form: { ...form, source: undefined }, signaturePng: PNG, secret: null }, { storage })).rejects.toThrow("Sila pilih bagaimana anda mengetahui kami");
  await expect(submitDraft({ form, signaturePng: "not-a-png", secret: null }, { storage })).rejects.toThrow();
});

test("confirm creates ticket, records consent, consumes draft; second confirm fails", async () => {
  const staff = await makeStaff();
  const { draftId } = await submitDraft({ form: { ...form, passwordMode: "PIN" }, signaturePng: PNG, secret: { kind: "PIN", value: "7391" } }, { storage });
  expect((await listOpenDrafts()).map((d) => d.id)).toEqual([draftId]);
  const r = await confirmCheckin(draftId, confirmInput(), staff.id);
  expect(r.number).toMatch(/^R-\d{4}-0001$/);
  const t = await prisma.ticket.findUniqueOrThrow({ where: { id: r.ticketId }, include: { customer: true } });
  expect(t.needsPassword).toBe(true);
  expect(t.secretSealed).toBeTruthy();
  expect(t.depositSen).toBe(5000);
  expect(t.autoApproveLimitSen).toBeNull();
  const consents = await prisma.consent.findMany({ where: { customerId: t.customerId } });
  expect(consents.map((c) => `${c.kind}:${c.granted}:${c.source}`).sort()).toEqual(["MARKETING:true:CHECKIN", "SERVICE:true:CHECKIN"]);
  expect(await listOpenDrafts()).toEqual([]);
  await expect(confirmCheckin(draftId, confirmInput(), staff.id)).rejects.toThrow();
});

test("confirm needs 3 photos and failed confirm leaves the draft open", async () => {
  const staff = await makeStaff();
  const { draftId } = await submitDraft({ form, signaturePng: PNG, secret: null }, { storage });
  await expect(confirmCheckin(draftId, confirmInput({ beforePhotoKeys: ["a", "b"] }), staff.id)).rejects.toThrow();
  expect((await listOpenDrafts()).length).toBe(1);
});

test("price item sets agreed price; grade option from price list", async () => {
  const staff = await makeStaff();
  const item = await prisma.priceItem.create({ data: { brand: "Apple", model: "iPhone 13", repairType: "Tukar skrin", grade: "OLED", priceSen: 65000, costSen: 42000, warrantyMonths: 3 } });
  const { draftId } = await submitDraft({ form, signaturePng: PNG, secret: null }, { storage });
  const r = await confirmCheckin(draftId, confirmInput({ priceItemId: item.id }), staff.id);
  const t = await prisma.ticket.findUniqueOrThrow({ where: { id: r.ticketId } });
  expect(t.agreedSen).toBe(65000);
  expect(t.priceItemId).toBe(item.id);
});

test("unverified draft for an existing customer needs in-person link, which is audited", async () => {
  const staff = await makeStaff();
  await findOrCreateCustomer({ phone: "0123456789", name: "Ali Asal", source: "FB" });
  const { draftId } = await submitDraft({ form, signaturePng: PNG, secret: null }, { storage });
  const v = await draftView(draftId);
  expect(v.existingCustomer?.name).toBe("Ali Asal");
  expect(v.verified).toBe(false);
  await expect(confirmCheckin(draftId, confirmInput(), staff.id)).rejects.toThrow("Sahkan identiti");
  await confirmCheckin(draftId, confirmInput({ linkInPerson: true }), staff.id);
  const log = await prisma.auditLog.findFirstOrThrow();
  expect([log.action, log.staffId]).toEqual(["LINK_CUSTOMER_IN_PERSON", staff.id]);
});

test("returning customer: fee line is RM10; new is RM20", async () => {
  const staff = await makeStaff();
  const d1 = await submitDraft({ form, signaturePng: PNG, secret: null }, { storage });
  expect((await draftView(d1.draftId)).diagnosisFeeSen).toBe(2000);
  await createTicket({ ...validInput, phone: "0123456789" }, staff.id);
  const d2 = await submitDraft({ form, signaturePng: PNG, secret: null }, { storage });
  expect((await draftView(d2.draftId)).diagnosisFeeSen).toBe(1000);
});

test("technician must hold TECHNICIAN role", async () => {
  const staff = await makeStaff();
  const { draftId } = await submitDraft({ form, signaturePng: PNG, secret: null }, { storage });
  await expect(confirmCheckin(draftId, confirmInput({ assignedTechId: staff.id }), staff.id)).rejects.toThrow("juruteknik");
});
