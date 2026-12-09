import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import {
  createTicket,
  changeStatus,
  getTicket,
  searchTickets,
  setTicketEventHandler,
} from "@/server/tickets";
import { statusOptions } from "@/server/board";
import { resetDb, makeStaff, validInput, addPhotos } from "./helpers";

let staffId: string;
beforeEach(async () => {
  await resetDb();
  setTicketEventHandler(null);
  staffId = (await makeStaff()).id;
});
afterAll(() => prisma.$disconnect());

test("createTicket rejects < 3 before photos", async () => {
  await expect(createTicket({ ...validInput, beforePhotoKeys: ["a", "b"] }, staffId)).rejects.toThrow(
    "Ambil 3 gambar SEBELUM dahulu",
  );
});

test("createTicket stores number, token, sealed secret, photos", async () => {
  const t = await createTicket(validInput, staffId);
  expect(t.number).toMatch(/^R-\d{4}-0001$/);
  expect(t.statusToken.length).toBeGreaterThanOrEqual(22);
  expect(t.secretSealed).toMatch(/^v1\./);
  expect(t.needsPassword).toBe(true);
  expect(t.isReturning).toBe(false);
  expect(await prisma.ticketPhoto.count({ where: { ticketId: t.id, phase: "BEFORE" } })).toBe(3);
});

test("second ticket marks returning", async () => {
  await createTicket(validInput, staffId);
  const t2 = await createTicket(validInput, staffId);
  expect(t2.isReturning).toBe(true);
  expect(t2.number).toMatch(/-0002$/);
});

test("5 concurrent tickets get distinct numbers", async () => {
  const ts = await Promise.all(Array.from({ length: 5 }, () => createTicket(validInput, staffId)));
  expect(new Set(ts.map((t) => t.number)).size).toBe(5);
});

test("stale version rejected", async () => {
  const t = await createTicket(validInput, staffId);
  await changeStatus(t.id, "DIAGNOSIS", staffId, t.version);
  await expect(changeStatus(t.id, "DIBATALKAN", staffId, t.version)).rejects.toThrow(
    "Tiket telah dikemas kini, muat semula",
  );
});

test("guards come from DB state", async () => {
  const t = await createTicket(validInput, staffId);
  const d = await changeStatus(t.id, "DIAGNOSIS", staffId, t.version);
  expect(d.version).toBe(t.version + 1);
  await expect(changeStatus(t.id, "TUNGGU_PART", staffId, d.version)).rejects.toThrow(
    "Isi anggaran tarikh part sampai",
  );
  const p = await changeStatus(t.id, "TUNGGU_PART", staffId, d.version, { partsEta: new Date("2026-12-20") });
  expect(p.partsEta).not.toBeNull();
  expect(await prisma.statusEvent.count({ where: { ticketId: t.id } })).toBe(2);
});

test("pending quote blocks SEDANG_BAIKI", async () => {
  const t = await createTicket(validInput, staffId);
  const d = await changeStatus(t.id, "DIAGNOSIS", staffId, t.version);
  await prisma.quote.create({ data: { ticketId: t.id, token: "q1", items: [], extraSen: 5000 } });
  await expect(changeStatus(t.id, "SEDANG_BAIKI", staffId, d.version)).rejects.toThrow(
    "Menunggu kelulusan pelanggan",
  );
});

async function driveToSelesai() {
  const t = await createTicket(validInput, staffId);
  let v = (await changeStatus(t.id, "DIAGNOSIS", staffId, t.version)).version;
  v = (await changeStatus(t.id, "SEDANG_BAIKI", staffId, v)).version;
  v = (await changeStatus(t.id, "QC", staffId, v)).version;
  await addPhotos(t.id, "AFTER");
  v = (await changeStatus(t.id, "SIAP_DIAMBIL", staffId, v)).version;
  await prisma.ticket.update({ where: { id: t.id }, data: { paymentSen: 25000, paymentMethod: "TUNAI" } });
  await changeStatus(t.id, "SELESAI", staffId, v);
  return t.id;
}

test("secret purged on SELESAI", async () => {
  const id = await driveToSelesai();
  const t = await getTicket(id);
  expect(t.secretSealed).toBeNull();
  expect(t.status).toBe("SELESAI");
});

test("secret purged on DIBATALKAN", async () => {
  const t = await createTicket(validInput, staffId);
  await changeStatus(t.id, "DIBATALKAN", staffId, t.version);
  expect((await getTicket(t.id)).secretSealed).toBeNull();
});

test("event hook fires after status change; handler errors are swallowed", async () => {
  const seen: unknown[] = [];
  setTicketEventHandler(async (id, e) => {
    seen.push([id, e]);
    throw new Error("boom");
  });
  const t = await createTicket(validInput, staffId);
  await changeStatus(t.id, "DIAGNOSIS", staffId, t.version);
  expect(seen).toEqual([
    [t.id, { kind: "STATUS", to: "DITERIMA" }],
    [t.id, { kind: "STATUS", to: "DIAGNOSIS" }],
  ]);
});

test("search by phone, imei, number", async () => {
  const t = await createTicket(validInput, staffId);
  for (const q of ["012-3456789", "+60123456789", "356938035643809", t.number, t.number.toLowerCase()]) {
    expect((await searchTickets(q)).map((x) => x.id)).toEqual([t.id]);
  }
  expect(await searchTickets("0199999999")).toEqual([]);
  expect(await searchTickets("")).toEqual([]);
});

test("concurrent changeStatus with same version: exactly one wins", async () => {
  const t = await createTicket(validInput, staffId);
  const results = await Promise.allSettled([
    changeStatus(t.id, "DIAGNOSIS", staffId, t.version),
    changeStatus(t.id, "DIBATALKAN", staffId, t.version),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const rej = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
  expect(rej.reason.message).toBe("Tiket telah dikemas kini, muat semula");
  expect(await prisma.statusEvent.count({ where: { ticketId: t.id } })).toBe(1);
});

test("empty photo keys are not persisted", async () => {
  const t = await createTicket({ ...validInput, beforePhotoKeys: ["a", "", "b", "c"] }, staffId);
  const keys = (await prisma.ticketPhoto.findMany({ where: { ticketId: t.id } })).map((p) => p.storageKey);
  expect(keys.sort()).toEqual(["a", "b", "c"]);
});

test("manual change to MENUNGGU_KELULUSAN is refused: only a quote enters it", async () => {
  const t = await createTicket(validInput, staffId);
  const d = await changeStatus(t.id, "DIAGNOSIS", staffId, t.version);
  await expect(changeStatus(t.id, "MENUNGGU_KELULUSAN", staffId, d.version)).rejects.toThrow(
    "Gunakan Kerosakan tambahan untuk hantar sebut harga",
  );
  expect((await getTicket(t.id)).status).toBe("DIAGNOSIS");
  expect((await statusOptions(t.id)).map((o) => o.to)).not.toContain("MENUNGGU_KELULUSAN");
});
