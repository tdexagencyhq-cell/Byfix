import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { createTicket, changeStatus, setTicketEventHandler } from "@/server/tickets";
import { overrideGuard } from "@/server/overrides";
import { acknowledgeWarning, ticketWarnings, draftWarnings, lookupDraftWarnings } from "@/server/warnings";
import { getTimeline } from "@/server/board";
import { addQcChecklist, resetDb, makeStaff, validInput, addPhotos } from "./helpers";

let techId: string, mgrId: string;
const auditCount = (staffId: string, action: string) => prisma.auditLog.count({ where: { staffId, action } });
const reason = "Fon mati total, hanya badan boleh digambar";

beforeEach(async () => {
  await resetDb();
  setTicketEventHandler(null);
  techId = (await makeStaff("tech1")).id;
  mgrId = (await prisma.staff.create({ data: { name: "mgr", username: "mgr", passwordHash: "x", roles: ["MANAGER"] } })).id;
});
afterAll(() => prisma.$disconnect());

test("technician cannot override", async () => {
  await expect(overrideGuard({ staffId: techId, guard: "BEFORE_PHOTOS", reason })).rejects.toThrow("Tiada akses");
});
test("short reason rejected", async () => {
  await expect(overrideGuard({ staffId: mgrId, guard: "BEFORE_PHOTOS", reason: "mati" })).rejects.toThrow("Nyatakan sebab");
});
test("non-overridable guards rejected", async () => {
  for (const guard of ["PAYMENT", "TUNGGU_PART", "PASSWORD", "PENDING_QUOTE", "BOGUS"]) {
    await expect(overrideGuard({ staffId: mgrId, guard, reason })).rejects.toThrow("Syarat ini tidak boleh di-override");
  }
});
test("manager override lets ticket save with 1 photo, is logged, single-use", async () => {
  const o = await overrideGuard({ staffId: mgrId, guard: "BEFORE_PHOTOS", reason });
  const t = await createTicket({ ...validInput, beforePhotoKeys: ["a"], overrideId: o.id }, mgrId);
  expect(t.number).toMatch(/^R-/);
  expect(await auditCount(mgrId, "OVERRIDE_GUARD")).toBe(1);
  const used = await prisma.override.findUniqueOrThrow({ where: { id: o.id } });
  expect(used.usedAt).not.toBeNull();
  expect(used.ticketId).toBe(t.id);
  await expect(createTicket({ ...validInput, beforePhotoKeys: ["a"], overrideId: o.id }, mgrId)).rejects.toThrow("Override tidak sah atau telah digunakan");
  expect(await prisma.ticket.count()).toBe(1);
});
test("wrong guard, expired and foreign-ticket overrides rejected", async () => {
  const after = await overrideGuard({ staffId: mgrId, guard: "AFTER_PHOTOS", reason });
  await expect(createTicket({ ...validInput, beforePhotoKeys: ["a"], overrideId: after.id }, mgrId)).rejects.toThrow("Override tidak sah");
  const old = await overrideGuard({ staffId: mgrId, guard: "BEFORE_PHOTOS", reason });
  await prisma.override.update({ where: { id: old.id }, data: { at: new Date(Date.now() - 11 * 60_000) } });
  await expect(createTicket({ ...validInput, beforePhotoKeys: ["a"], overrideId: old.id }, mgrId)).rejects.toThrow("Override tidak sah");
  expect(await prisma.ticket.count()).toBe(0);
});
test("AFTER_PHOTOS override relaxes QC -> SIAP_DIAMBIL only, bound to the ticket", async () => {
  const t = await createTicket(validInput, mgrId);
  const other = await createTicket(validInput, mgrId);
  await prisma.ticket.update({ where: { id: t.id }, data: { status: "QC" } });
  await addQcChecklist(t.id);
  await prisma.ticket.update({ where: { id: other.id }, data: { status: "QC" } });
  await addQcChecklist(other.id);
  await addPhotos(t.id, "AFTER", 1);
  await addPhotos(other.id, "AFTER", 1);
  const o = await overrideGuard({ staffId: mgrId, guard: "AFTER_PHOTOS", reason, ticketId: t.id });
  await expect(changeStatus(other.id, "SIAP_DIAMBIL", mgrId, 0, { overrideId: o.id })).rejects.toThrow("Override tidak sah");
  const done = await changeStatus(t.id, "SIAP_DIAMBIL", mgrId, 0, { overrideId: o.id });
  expect(done.status).toBe("SIAP_DIAMBIL");
  await expect(changeStatus(t.id, "SELESAI", mgrId, 1, { overrideId: o.id })).rejects.toThrow("Rekod bayaran dahulu");
  const tl = await getTimeline(t.id);
  expect(tl.some((i) => i.kind === "OVERRIDE" && i.text.includes(reason))).toBe(true);
});
test("override does not skip legality or other guards", async () => {
  const t = await createTicket(validInput, mgrId);
  const o = await overrideGuard({ staffId: mgrId, guard: "AFTER_PHOTOS", reason });
  await expect(changeStatus(t.id, "SIAP_DIAMBIL", mgrId, 0, { overrideId: o.id })).rejects.toThrow("Perubahan status tidak dibenarkan");
  await addPhotos(t.id, "AFTER");
});
test("override unused when the guard does not fail", async () => {
  const t = await createTicket(validInput, mgrId);
  await prisma.ticket.update({ where: { id: t.id }, data: { status: "QC" } });
  await addQcChecklist(t.id);
  await addPhotos(t.id, "AFTER");
  const o = await overrideGuard({ staffId: mgrId, guard: "AFTER_PHOTOS", reason });
  await changeStatus(t.id, "SIAP_DIAMBIL", mgrId, 0, { overrideId: o.id });
  expect((await prisma.override.findUniqueOrThrow({ where: { id: o.id } })).usedAt).toBeNull();
});
test("warnings: ack stored, tags, imei other owner masked", async () => {
  const t = await createTicket({ ...validInput, warningCodes: ["TIKET_AKTIF", "BOGUS"] }, mgrId);
  expect((await prisma.ticket.findUniqueOrThrow({ where: { id: t.id } })).warningsAck).toEqual([expect.objectContaining({ code: "TIKET_AKTIF", staffId: mgrId })]);
  await prisma.customer.update({ where: { id: t.customerId }, data: { tags: ["Pernah komplen"] } });
  const t2 = await createTicket({ ...validInput, phone: "0199998888", name: "Siti" }, mgrId);
  const w = await ticketWarnings(t2.id);
  expect(w.warnings.map((x) => x.code)).toEqual(["IMEI_PEMILIK_LAIN"]);
  expect(w.warnings[0].message).toContain("••••6789");
  expect(w.warnings[0].message).not.toContain("3456789");
  await acknowledgeWarning(t2.id, "IMEI_PEMILIK_LAIN", mgrId);
  await acknowledgeWarning(t2.id, "IMEI_PEMILIK_LAIN", mgrId);
  expect((await ticketWarnings(t2.id)).acked).toHaveLength(1);
  const d = await draftWarnings({ phone: "60123456789", wasWet: true });
  expect(d.map((x) => x.code)).toEqual(["PERNAH_KOMPLEN", "KESAN_AIR", "TIKET_AKTIF"]);
});

test("override still needs at least 1 photo (before and after)", async () => {
  const o = await overrideGuard({ staffId: mgrId, guard: "BEFORE_PHOTOS", reason });
  await expect(createTicket({ ...validInput, beforePhotoKeys: [], overrideId: o.id }, mgrId)).rejects.toThrow("Sekurang-kurangnya 1 gambar diperlukan");
  const t = await createTicket(validInput, mgrId);
  await prisma.ticket.update({ where: { id: t.id }, data: { status: "QC" } });
  await addQcChecklist(t.id);
  const a = await overrideGuard({ staffId: mgrId, guard: "AFTER_PHOTOS", reason, ticketId: t.id });
  await expect(changeStatus(t.id, "SIAP_DIAMBIL", mgrId, 0, { overrideId: a.id })).rejects.toThrow("Sekurang-kurangnya 1 gambar diperlukan");
  await addPhotos(t.id, "AFTER", 1);
  expect((await changeStatus(t.id, "SIAP_DIAMBIL", mgrId, 0, { overrideId: a.id })).status).toBe("SIAP_DIAMBIL");
});
test("override cannot be consumed by a staff member without guard.override", async () => {
  const o = await overrideGuard({ staffId: mgrId, guard: "BEFORE_PHOTOS", reason });
  await expect(createTicket({ ...validInput, beforePhotoKeys: ["a"], overrideId: o.id }, techId)).rejects.toThrow("Override tidak sah");
});
test("imei lookup: invalid rejected, masked last 4 only, audited", async () => {
  const t = await createTicket(validInput, mgrId);
  const draft = await prisma.checkinDraft.create({ data: { token: "tok1", payload: { phone: "60199998888", wasWet: null } } });
  await expect(lookupDraftWarnings(mgrId, draft.id, "123")).rejects.toThrow("IMEI tidak sah");
  await expect(lookupDraftWarnings(mgrId, "nope", validInput.imei!)).rejects.toThrow("Draf tidak dijumpai");
  expect(await auditCount(mgrId, "imei.lookup")).toBe(0);
  const w = await lookupDraftWarnings(mgrId, draft.id, validInput.imei!);
  expect(w.find((x) => x.code === "IMEI_PEMILIK_LAIN")!.message).toBe("IMEI ini pernah didaftar oleh ••••6789 — sahkan pemilikan");
  expect(await auditCount(mgrId, "imei.lookup")).toBe(1);
  void t;
});
test("unused bound override is not in the timeline", async () => {
  const t = await createTicket(validInput, mgrId);
  await overrideGuard({ staffId: mgrId, guard: "AFTER_PHOTOS", reason, ticketId: t.id });
  expect((await getTimeline(t.id)).some((i) => i.kind === "OVERRIDE")).toBe(false);
});

test("post-repair checklist is never overridable", async () => {
  const t = await createTicket(validInput, mgrId);
  await prisma.ticket.update({ where: { id: t.id }, data: { status: "QC" } });
  await addPhotos(t.id, "AFTER", 1);
  const o = await overrideGuard({ staffId: mgrId, guard: "AFTER_PHOTOS", reason, ticketId: t.id });
  await expect(changeStatus(t.id, "SIAP_DIAMBIL", mgrId, 0, { overrideId: o.id })).rejects.toThrow("Lengkapkan semakan selepas repair");
  expect((await prisma.override.findUniqueOrThrow({ where: { id: o.id } })).usedAt).toBeNull();
});
