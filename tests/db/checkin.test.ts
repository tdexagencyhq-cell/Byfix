import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { FakeStorage } from "@/server/storage";
import { submitDraft, confirmCheckin, draftView, listOpenDrafts, purgeStaleDrafts, type ConfirmInput } from "@/server/checkin";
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
  beforePhotoKeys: ["before/2026/12/a.jpg", "before/2026/12/b.jpg", "before/2026/12/c.jpg"], ...over,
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
  await expect(confirmCheckin(draftId, confirmInput({ beforePhotoKeys: ["before/x/a.jpg", "before/x/b.jpg"] }), staff.id)).rejects.toThrow();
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

test("after confirm the draft keeps no personal data or sealed secret", async () => {
  const staff = await makeStaff();
  const { draftId } = await submitDraft({ form: { ...form, passwordMode: "PIN" }, signaturePng: PNG, secret: { kind: "PIN", value: "7391" } }, { storage });
  const r = await confirmCheckin(draftId, confirmInput(), staff.id);
  const row = await prisma.checkinDraft.findUniqueOrThrow({ where: { id: draftId } });
  const json = JSON.stringify(row.payload);
  expect(json).not.toContain("secretSealed");
  expect(json).not.toContain("Ali Bin Abu");
  expect(row.payload).toEqual({ queueNo: "A001", ticketId: r.ticketId });
  const q = await prisma.queueEntry.findFirstOrThrow({ where: { draftId } });
  expect(q).toMatchObject({ number: "A001", ticketId: r.ticketId });
  await prisma.checkinDraft.delete({ where: { id: draftId } }); // purge must not be blocked
  expect(await prisma.queueEntry.count({ where: { draftId } })).toBe(1);
});

test("stale unconsumed drafts are purged with their signature, fresh ones stay", async () => {
  const old = await submitDraft({ form, signaturePng: PNG, secret: null }, { storage, now: new Date(Date.now() - 25 * 3600e3) });
  const fresh = await submitDraft({ form, signaturePng: PNG, secret: null }, { storage });
  const oldKey = String(((await prisma.checkinDraft.findUniqueOrThrow({ where: { id: old.draftId } })).payload as Record<string, unknown>).signatureKey);
  expect(await purgeStaleDrafts(new Date(), storage)).toBe(1);
  expect(storage.objects.has(oldKey)).toBe(false);
  expect(await prisma.checkinDraft.findUnique({ where: { id: old.draftId } })).toBeNull();
  expect(await prisma.checkinDraft.findUnique({ where: { id: fresh.draftId } })).not.toBeNull();
});

test("photo keys must be before/ keys and distinct", async () => {
  const staff = await makeStaff();
  const { draftId } = await submitDraft({ form, signaturePng: PNG, secret: null }, { storage });
  await expect(confirmCheckin(draftId, confirmInput({ beforePhotoKeys: ["after/1.jpg", "before/2.jpg", "before/3.jpg"] }), staff.id)).rejects.toThrow("Gambar SEBELUM");
  await expect(confirmCheckin(draftId, confirmInput({ beforePhotoKeys: ["before/1.jpg", "before/1.jpg", "before/3.jpg"] }), staff.id)).rejects.toThrow("Gambar SEBELUM");
  expect((await listOpenDrafts()).length).toBe(1);
});

test("returning customer with new details: both shown; kept unless counter picks 'Kemas kini profil' (audited)", async () => {
  const staff = await makeStaff();
  await findOrCreateCustomer({ phone: "0123456789", name: "Ali", email: "lama@example.com", source: "TT" });
  const typed = { ...form, name: "Ali Bin Abu", email: "baru@example.com", address: "No 5 Jalan Baru" };

  const kept = await submitDraft({ form: typed, signaturePng: PNG, secret: null }, { storage });
  const v = await draftView(kept.draftId, storage);
  expect(v.existingCustomer?.profileDiffs).toEqual([
    { field: "name", label: "Nama", stored: "Ali", typed: "Ali Bin Abu" },
    { field: "email", label: "Emel", stored: "lama@example.com", typed: "baru@example.com" },
    { field: "address", label: "Alamat", stored: null, typed: "No 5 Jalan Baru" },
  ]);
  await confirmCheckin(kept.draftId, confirmInput({ linkInPerson: true }), staff.id);
  let c = await prisma.customer.findUniqueOrThrow({ where: { phone: "60123456789" } });
  expect([c.name, c.email, c.address]).toEqual(["Ali", "lama@example.com", null]);
  expect(await prisma.auditLog.count({ where: { action: "customer.edit" } })).toBe(0);

  const upd = await submitDraft({ form: typed, signaturePng: PNG, secret: null }, { storage });
  await confirmCheckin(upd.draftId, confirmInput({ linkInPerson: true, updateProfile: true }), staff.id);
  c = await prisma.customer.findUniqueOrThrow({ where: { phone: "60123456789" } });
  expect([c.name, c.email, c.address]).toEqual(["Ali Bin Abu", "baru@example.com", "No 5 Jalan Baru"]);
  expect(await prisma.auditLog.count({ where: { action: "customer.edit", staffId: staff.id, targetId: c.id } })).toBe(1);
});

test("blank typed fields never erase the stored profile", async () => {
  await findOrCreateCustomer({ phone: "0123456789", name: "Ali Bin Abu", email: "ali@example.com", address: "Jalan 1", source: "TT" });
  const d = await submitDraft({ form, signaturePng: PNG, secret: null }, { storage });
  expect((await draftView(d.draftId, storage)).existingCustomer?.profileDiffs).toEqual([]);
});
