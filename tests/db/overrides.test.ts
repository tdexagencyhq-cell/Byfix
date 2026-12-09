import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { createTicket, changeStatus, setTicketEventHandler } from "@/server/tickets";
import { overrideGuard } from "@/server/overrides";
import { acknowledgeWarning, ticketWarnings, draftWarnings } from "@/server/warnings";
import { getTimeline } from "@/server/board";
import { resetDb, makeStaff, validInput, addPhotos } from "./helpers";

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
  await prisma.ticket.update({ where: { id: other.id }, data: { status: "QC" } });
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
  expect(w.warnings[0].message).toContain("012-*** 6789");
  expect(w.warnings[0].message).not.toContain("3456789");
  await acknowledgeWarning(t2.id, "IMEI_PEMILIK_LAIN", mgrId);
  await acknowledgeWarning(t2.id, "IMEI_PEMILIK_LAIN", mgrId);
  expect((await ticketWarnings(t2.id)).acked).toHaveLength(1);
  const d = await draftWarnings({ phone: "60123456789", wasWet: true });
  expect(d.map((x) => x.code)).toEqual(["PERNAH_KOMPLEN", "KESAN_AIR", "TIKET_AKTIF"]);
});
