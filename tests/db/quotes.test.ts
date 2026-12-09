import { describe, test, expect, beforeEach, afterAll } from "vitest";
import { decideQuoteAction } from "@/app/q/[token]/actions";
import { resetPublicLimiter } from "@/server/public-limiter";
import { prisma } from "@/server/db";
import { createTicket, changeStatus, getTicket, setTicketEventHandler } from "@/server/tickets";
import {
  createQuote,
  decideQuote,
  revealPassword,
  recordPayment,
  addNote,
  staffDecideQuote,
  withdrawQuote,
  addAfterPhotos,
  signQuotePhone,
  verifyQuotePhone,
  publicQuoteView,
  approvedExtrasSen,
} from "@/server/quotes";
import { resetDb, makeStaff, validInput, addPhotos, addQcChecklist } from "./helpers";

let counterId: string;
let techId: string;
beforeEach(async () => {
  await resetDb();
  setTicketEventHandler(null);
  counterId = (await makeStaff("counter1")).id;
  techId = (await prisma.staff.create({ data: { name: "t1", username: "t1", passwordHash: "x", roles: ["TECHNICIAN"] } })).id;
});
afterAll(() => prisma.$disconnect());

async function ticketWith(extra: Partial<typeof validInput> = {}, to: "DIAGNOSIS" | "SEDANG_BAIKI" = "DIAGNOSIS") {
  const t = await createTicket({ ...validInput, assignedTechId: techId, agreedSen: 25000, ...extra }, counterId);
  let cur = await changeStatus(t.id, "DIAGNOSIS", techId, t.version);
  if (to === "SEDANG_BAIKI") cur = await changeStatus(t.id, "SEDANG_BAIKI", techId, cur.version);
  return cur;
}

async function quoteNeedingApproval(extra: Partial<typeof validInput> = {}) {
  const t = await ticketWith(extra);
  const q = await createQuote(t.id, techId, { items: [{ label: "Bateri kembung", priceSen: 8000 }], mediaKeys: [] });
  return { t, q };
}

test("auto-approved under customer limit", async () => {
  const t = await ticketWith({ autoApproveLimitSen: 10000 });
  const q = await createQuote(t.id, techId, { items: [{ label: "Bateri kembung", priceSen: 8000 }], mediaKeys: [] });
  expect(q.autoApproved).toBe(true);
  expect((await getTicket(t.id)).status).toBe("DIAGNOSIS");
});

test("auto-approve limit is cumulative: a second extra that takes the total over the limit asks the customer", async () => {
  const t = await ticketWith({ autoApproveLimitSen: 5000 });
  const seen: string[] = [];
  setTicketEventHandler((_id, e) => void seen.push(e.kind));
  const a = await createQuote(t.id, techId, { items: [{ label: "Bateri", priceSen: 3000 }], mediaKeys: [] });
  const b = await createQuote(t.id, techId, { items: [{ label: "Butang", priceSen: 2000 }], mediaKeys: [] });
  expect([a.autoApproved, b.autoApproved]).toEqual([true, true]); // 3000 + 2000 = limit
  const c = await createQuote(t.id, techId, { items: [{ label: "Kamera", priceSen: 1000 }], mediaKeys: [] });
  expect(c.autoApproved).toBe(false);
  expect((await getTicket(t.id)).status).toBe("MENUNGGU_KELULUSAN");
  expect(seen).toEqual(["QUOTE_AUTO_APPROVED", "QUOTE_AUTO_APPROVED", "STATUS", "QUOTE_SENT"]);
});

test("customer-approved extras also count toward the auto-approve limit", async () => {
  const t = await ticketWith({ autoApproveLimitSen: 10000 });
  const big = await createQuote(t.id, techId, { items: [{ label: "Skrin", priceSen: 12000 }], mediaKeys: [] });
  await decideQuote(big.token, "SETUJU", "60123456789");
  const cur = await getTicket(t.id);
  expect(cur.status).toBe("SEDANG_BAIKI");
  const small = await createQuote(t.id, techId, { items: [{ label: "Skru", priceSen: 500 }], mediaKeys: [] });
  expect(small.autoApproved).toBe(false);
});

test("concurrent small extras cannot both slip under the limit", async () => {
  const t = await ticketWith({ autoApproveLimitSen: 5000 });
  const rs = await Promise.allSettled([
    createQuote(t.id, techId, { items: [{ label: "A", priceSen: 4000 }], mediaKeys: [] }),
    createQuote(t.id, techId, { items: [{ label: "B", priceSen: 4000 }], mediaKeys: [] }),
  ]);
  const auto = await prisma.quote.count({ where: { ticketId: t.id, autoApproved: true } });
  expect(auto).toBe(1);
  expect(rs.some((r) => r.status === "fulfilled")).toBe(true);
});

test("over limit sends quote, moves to MENUNGGU_KELULUSAN and emits QUOTE_SENT", async () => {
  const seen: string[] = [];
  const t = await ticketWith({ autoApproveLimitSen: 5000 });
  setTicketEventHandler((_id, e) => void seen.push(e.kind));
  const q = await createQuote(t.id, techId, { items: [{ label: "Bateri kembung", priceSen: 8000 }], mediaKeys: [] });
  expect(q.autoApproved).toBe(false);
  expect((await getTicket(t.id)).status).toBe("MENUNGGU_KELULUSAN");
  expect(seen).toEqual(["STATUS", "QUOTE_SENT"]);
});

test("quote media keys must be quote uploads", async () => {
  const t = await ticketWith();
  await expect(createQuote(t.id, techId, { items: [{ label: "x", priceSen: 1 }], mediaKeys: ["before/2026/12/a.jpg"] })).rejects.toThrow();
});

test("double decision", async () => {
  const { q } = await quoteNeedingApproval();
  expect((await decideQuote(q.token, "SETUJU", "60111")).changed).toBe(true);
  expect((await decideQuote(q.token, "TOLAK", "60222")).changed).toBe(false);
  expect((await getTicket(q.ticketId)).status).toBe("SEDANG_BAIKI");
});

test("concurrent decisions: exactly one wins", async () => {
  const { q } = await quoteNeedingApproval();
  const rs = await Promise.all([decideQuote(q.token, "SETUJU", "60111"), decideQuote(q.token, "TOLAK", "60222")]);
  expect(rs.filter((r) => r.changed)).toHaveLength(1);
});

test("SETUJU with preset future partsEta goes to TUNGGU_PART", async () => {
  const { t, q } = await quoteNeedingApproval();
  await prisma.ticket.update({ where: { id: t.id }, data: { partsEta: new Date(Date.now() + 86400_000) } });
  await decideQuote(q.token, "SETUJU", "60111");
  expect((await getTicket(t.id)).status).toBe("TUNGGU_PART");
});

test("TOLAK returns to DIAGNOSIS flagged extraRefused; flag clears when tech moves on", async () => {
  const { t, q } = await quoteNeedingApproval();
  await decideQuote(q.token, "TOLAK", "60111");
  const d = await getTicket(t.id);
  expect(d.status).toBe("DIAGNOSIS");
  expect(d.extraRefused).toBe(true);
  const r = await changeStatus(t.id, "SEDANG_BAIKI", techId, d.version);
  expect(r.extraRefused).toBe(false);
});

test("NAK_BERCAKAP alerts only on the false->true flip", async () => {
  const { q } = await quoteNeedingApproval();
  const a = await decideQuote(q.token, "NAK_BERCAKAP", "60111");
  expect(a.changed).toBe(true);
  expect(a.quote.wantsCall).toBe(true);
  const at = a.quote.wantsCallAt;
  expect(at).not.toBeNull();
  const b = await decideQuote(q.token, "NAK_BERCAKAP", "60111");
  expect(b.changed).toBe(false);
  expect(b.quote.wantsCallAt).toEqual(at);
  expect(b.quote.decision).toBeNull();
  // still decidable afterwards
  expect((await decideQuote(q.token, "SETUJU", "60111")).changed).toBe(true);
});

test("grade options: customer must pick one; chosen price and warranty apply; no cost leaks", async () => {
  const oled = await prisma.priceItem.create({
    data: { brand: "Apple", model: "iPhone 12", repairType: "Tukar LCD", grade: "OLED", priceSen: 65000, costSen: 42000, warrantyMonths: 6 },
  });
  const incell = await prisma.priceItem.create({
    data: { brand: "Apple", model: "iPhone 12", repairType: "Tukar LCD", grade: "INCELL", priceSen: 25000, costSen: 12000, warrantyMonths: 1 },
  });
  const t = await ticketWith({ agreedSen: undefined });
  const q = await createQuote(t.id, techId, {
    items: [{ label: "Skrin LCD rosak", priceSen: 0 }],
    mediaKeys: [],
    gradeOptionIds: [oled.id, incell.id],
  });
  expect(q.autoApproved).toBe(false);
  await expect(decideQuote(q.token, "SETUJU", "60111")).rejects.toThrow("Sila pilih satu pilihan dahulu");
  await expect(decideQuote(q.token, "SETUJU", "60111", "nope")).rejects.toThrow("Sila pilih satu pilihan dahulu");
  const view = await publicQuoteView(q.token);
  expect(JSON.stringify(view)).not.toMatch(/cost|42000|12000|margin/i);
  const r = await decideQuote(q.token, "SETUJU", "60111", incell.id);
  expect(r.quote.extraSen).toBe(25000);
  expect(r.quote.chosenGrade).toBe("INCELL");
  expect((await getTicket(t.id)).warrantyMonths).toBe(1);
});

test("grade options must belong to the ticket's device", async () => {
  const other = await prisma.priceItem.create({
    data: { brand: "Samsung", model: "A54", repairType: "Tukar LCD", priceSen: 1000, warrantyMonths: 3 },
  });
  const t = await ticketWith();
  await expect(
    createQuote(t.id, techId, { items: [{ label: "x", priceSen: 0 }], mediaKeys: [], gradeOptionIds: [other.id] }),
  ).rejects.toThrow("Pilihan gred tidak sah");
});

test("signed ?n= param rejects tampering and other tokens", () => {
  const s = signQuotePhone("tok1", "60123456789");
  expect(verifyQuotePhone("tok1", s)).toBe("60123456789");
  expect(verifyQuotePhone("tok2", s)).toBeNull();
  expect(verifyQuotePhone("tok1", s.replace("60123456789", "60199999999"))).toBeNull();
  expect(verifyQuotePhone("tok1", "60123456789")).toBeNull();
  expect(verifyQuotePhone("tok1", null)).toBeNull();
});

test("password reveal logged and refused for wrong tech", async () => {
  const t = await ticketWith();
  const other = await prisma.staff.create({ data: { name: "t2", username: "t2", passwordHash: "x", roles: ["TECHNICIAN"] } });
  expect(await revealPassword(t.id, techId)).toEqual({ kind: "PIN", value: "1234" });
  expect(await prisma.passwordAccess.count({ where: { ticketId: t.id } })).toBe(1);
  await expect(revealPassword(t.id, other.id)).rejects.toThrow();
  await expect(revealPassword(t.id, counterId)).rejects.toThrow();
  expect(await prisma.passwordAccess.count({ where: { ticketId: t.id } })).toBe(1);
});

async function readyTicket(extra: Partial<typeof validInput> = {}) {
  const t = await ticketWith(extra, "SEDANG_BAIKI");
  let v = (await changeStatus(t.id, "QC", techId, t.version)).version;
  await addPhotos(t.id, "AFTER");
  await addQcChecklist(t.id);
  v = (await changeStatus(t.id, "SIAP_DIAMBIL", techId, v)).version;
  return { id: t.id, v };
}

test("payment must match balance", async () => {
  const { id } = await readyTicket();
  await expect(recordPayment(id, techId, { method: "TUNAI", amountSen: 1, testedInFrontOfCustomer: true })).rejects.toThrow(
    "Jumlah bayaran mesti sama dengan baki RM 250.00",
  );
});

test("no-password ticket requires test in front of customer", async () => {
  const { id } = await readyTicket({ secret: undefined });
  await expect(recordPayment(id, techId, { method: "TUNAI", amountSen: 25000, testedInFrontOfCustomer: false })).rejects.toThrow(
    "Uji fon di depan pelanggan dahulu",
  );
  const t = await recordPayment(id, techId, { method: "TUNAI", amountSen: 25000, testedInFrontOfCustomer: true });
  expect(t.paymentSen).toBe(25000);
});

test("payment includes approved extras and deposit; sets warranty with month-end clamp", async () => {
  const { t: pre, q } = await quoteNeedingApproval({ depositSen: 5000, warrantyMonths: 1 });
  await decideQuote(q.token, "SETUJU", "60111");
  const t = await getTicket(pre.id);
  const qc = await changeStatus(t.id, "QC", techId, t.version);
  await addPhotos(t.id, "AFTER");
  await addQcChecklist(t.id);
  await changeStatus(t.id, "SIAP_DIAMBIL", techId, qc.version);
  // 25000 + 8000 - 5000
  await expect(recordPayment(t.id, techId, { method: "KAD", amountSen: 28000, testedInFrontOfCustomer: false }, new Date("2027-01-31T04:00:00Z"))).resolves.toMatchObject({
    paymentSen: 28000,
    paymentMethod: "KAD",
  });
  const paid = await getTicket(t.id);
  expect(paid.warrantyEndsAt).toEqual(new Date("2027-02-28T00:00:00+08:00"));
  // Payment closes the ticket itself (final review I1).
  expect(paid.status).toBe("SELESAI");
  await expect(recordPayment(t.id, techId, { method: "KAD", amountSen: 28000, testedInFrontOfCustomer: true })).rejects.toThrow();
});

test("ticket warranty (counter choice) beats price item (R9)", async () => {
  const item = await prisma.priceItem.create({
    data: { brand: "Apple", model: "iPhone 12", repairType: "Tukar skrin", priceSen: 25000, warrantyMonths: 6 },
  });
  const { id } = await readyTicket({ priceItemId: item.id, warrantyMonths: 1 });
  await recordPayment(id, techId, { method: "TUNAI", amountSen: 25000, testedInFrontOfCustomer: true }, new Date("2026-12-08T04:00:00Z"));
  expect((await getTicket(id)).warrantyEndsAt).toEqual(new Date("2027-01-08T00:00:00+08:00"));
});

test("diagnosis-fee only payment when device cannot be repaired: no warranty", async () => {
  const t = await ticketWith({ agreedSen: undefined });
  await changeStatus(t.id, "TIDAK_DAPAT_DIBAIKI", techId, t.version);
  const p = await recordPayment(t.id, techId, { method: "TUNAI", amountSen: 2000, testedInFrontOfCustomer: true });
  expect(p.warrantyEndsAt).toBeNull();
  expect(p.status).toBe("SELESAI");
  expect(p.secretSealed).toBeNull();
});

test("COUNTER records payment: ticket closes to SELESAI in the same step, password deleted, audited", async () => {
  const { id } = await readyTicket();
  const before = await getTicket(id);
  expect(before.secretSealed).not.toBeNull();
  const seen: string[] = [];
  setTicketEventHandler((_id, e) => void seen.push(e.kind === "STATUS" ? `STATUS:${e.to}` : e.kind));
  const p = await recordPayment(id, counterId, { method: "TUNAI", amountSen: 25000, testedInFrontOfCustomer: true });
  expect(p.status).toBe("SELESAI");
  expect(p.secretSealed).toBeNull();
  expect(p.paymentSen).toBe(25000);
  expect(seen).toEqual(["STATUS:SELESAI"]);
  const ev = await prisma.statusEvent.findFirstOrThrow({ where: { ticketId: id, to: "SELESAI" } });
  expect(ev).toMatchObject({ from: "SIAP_DIAMBIL", staffId: counterId });
  expect(await prisma.auditLog.count({ where: { action: "PAYMENT_RECORDED", targetId: id } })).toBe(1);
});

test("notes", async () => {
  const t = await ticketWith();
  await expect(addNote(t.id, techId, "   ")).rejects.toThrow();
  const n = await addNote(t.id, techId, " Tunggu customer bawa charger ");
  expect(n.body).toBe("Tunggu customer bawa charger");
});

test("decision on a ticket that left MENUNGGU_KELULUSAN is refused", async () => {
  const { t, q } = await quoteNeedingApproval();
  const cur = await getTicket(t.id);
  await changeStatus(t.id, "DIAGNOSIS", techId, cur.version);
  await expect(decideQuote(q.token, "SETUJU", "60111")).rejects.toThrow("Sebut harga ini tidak lagi aktif");
  await expect(decideQuote(q.token, "NAK_BERCAKAP", "60111")).rejects.toThrow("Sebut harga ini tidak lagi aktif");
  expect((await prisma.quote.findUniqueOrThrow({ where: { id: q.id } })).decision).toBeNull();
});

test("staff withdraws quote: ticket can move on and the customer link is dead", async () => {
  const { t, q } = await quoteNeedingApproval();
  await expect(withdrawQuote(q.id, techId, "  ")).rejects.toThrow();
  await withdrawQuote(q.id, techId, "pelanggan batalkan");
  const cur = await getTicket(t.id);
  const r = await changeStatus(t.id, "SEDANG_BAIKI", techId, cur.version);
  expect(r.status).toBe("SEDANG_BAIKI");
  expect((await decideQuote(q.token, "SETUJU", "60111")).changed).toBe(false);
  expect(await prisma.auditLog.count({ where: { action: { startsWith: "QUOTE_WITHDRAWN" }, targetId: q.id } })).toBe(1);
  // withdrawn quote is not billed
  expect((await prisma.quote.findUniqueOrThrow({ where: { id: q.id } })).decidedBy).toBe(`tarik:${techId}`);
});

test("staff records a phone decision with a required note, audited", async () => {
  const { t, q } = await quoteNeedingApproval();
  await expect(staffDecideQuote(q.id, techId, "SETUJU", " ")).rejects.toThrow("Nota diperlukan");
  const r = await staffDecideQuote(q.id, techId, "SETUJU", "dipersetujui melalui panggilan");
  expect(r.changed).toBe(true);
  expect(r.quote.decidedBy).toBe(`staf:${techId}`);
  expect((await getTicket(t.id)).status).toBe("SEDANG_BAIKI");
  expect(await prisma.auditLog.count({ where: { action: { startsWith: "QUOTE_STAFF_SETUJU" }, targetId: q.id } })).toBe(1);
  expect(await prisma.ticketNote.count({ where: { ticketId: t.id } })).toBe(1);
  await expect(staffDecideQuote(q.id, techId, "TOLAK", "lagi")).rejects.toThrow();
});

test("two pending quotes decided concurrently never strand the ticket", async () => {
  const { t, q } = await quoteNeedingApproval();
  const q2 = await prisma.quote.create({ data: { ticketId: t.id, token: "second-token-aaaaaaaaaaaa", items: [], extraSen: 100 } });
  await Promise.all([decideQuote(q.token, "SETUJU", "60111"), decideQuote(q2.token, "SETUJU", "60111")]);
  expect((await getTicket(t.id)).status).toBe("SEDANG_BAIKI");
});

test("after photos: status bound, unique, capped, not reusable across tickets", async () => {
  const t = await ticketWith();
  await expect(addAfterPhotos(t.id, ["after/2026/12/a1.jpg"])).rejects.toThrow("hanya boleh disimpan");
  const t2 = await ticketWith({ phone: "012-999 0000" }, "SEDANG_BAIKI");
  await addAfterPhotos(t2.id, ["after/2026/12/a1.jpg", "after/2026/12/a2.jpg"]);
  await expect(addAfterPhotos(t2.id, ["after/2026/12/a1.jpg"])).rejects.toThrow("sudah digunakan");
  await expect(addAfterPhotos(t2.id, ["after/2026/12/d.jpg", "after/2026/12/d.jpg"])).rejects.toThrow("berulang");
  await expect(addAfterPhotos(t2.id, Array.from({ length: 11 }, (_, i) => `after/2026/12/c${i}.jpg`))).rejects.toThrow("Maksimum");
});

test("quote media cannot reuse a key already on a quote", async () => {
  const t = await ticketWith({ autoApproveLimitSen: 100000 });
  await createQuote(t.id, techId, { items: [{ label: "x", priceSen: 1 }], mediaKeys: ["quote/2026/12/m1.jpg"] });
  await expect(createQuote(t.id, techId, { items: [{ label: "x", priceSen: 1 }], mediaKeys: ["quote/2026/12/m1.jpg"] })).rejects.toThrow("sudah digunakan");
});

describe("typed number on /q (no signed link)", () => {
  test("must match the ticket's primary or alternate number; decision recorded with that number", async () => {
    const { q } = await quoteNeedingApproval({ altPhone: "013-999 8888" });
    await expect(decideQuote(q.token, "SETUJU", "60199999999", null, new Date(), { typed: true })).rejects.toThrow(
      "Nombor tidak sepadan dengan tiket ini",
    );
    expect((await prisma.quote.findUniqueOrThrow({ where: { id: q.id } })).decision).toBeNull();
    const r = await decideQuote(q.token, "SETUJU", "60139998888", null, new Date(), { typed: true });
    expect(r.changed).toBe(true);
    expect(r.quote.decidedBy).toBe("60139998888");
  });

  test("action: wrong typed number is refused and guessing is rate-limited per quote", async () => {
    resetPublicLimiter();
    const { q } = await quoteNeedingApproval();
    const tries = [];
    for (let i = 0; i < 6; i++) tries.push(await decideQuoteAction(q.token, "TOLAK", { signedN: null, typedPhone: `01999999${i}0`, optionId: null }));
    expect(tries.slice(0, 5).every((r) => !r.ok && r.error === "Nombor tidak sepadan dengan tiket ini")).toBe(true);
    expect(tries[5]).toEqual({ ok: false, error: "Sistem sibuk, sila cuba sebentar lagi" });
    resetPublicLimiter();
    const ok = await decideQuoteAction(q.token, "TOLAK", { signedN: null, typedPhone: "012-345 6789", optionId: null });
    expect(ok).toEqual({ ok: true, changed: true });
    expect((await prisma.quote.findUniqueOrThrow({ where: { id: q.id } })).decidedBy).toBe("60123456789");
  });

  test("action: a signed link records the signed number without typing", async () => {
    resetPublicLimiter();
    const { q } = await quoteNeedingApproval();
    const r = await decideQuoteAction(q.token, "SETUJU", { signedN: signQuotePhone(q.token, "60123456789"), typedPhone: "", optionId: null });
    expect(r).toEqual({ ok: true, changed: true });
  });
});

test("withdraw vs customer approval race: exactly one wins and the bill matches", async () => {
  for (let i = 0; i < 5; i++) {
    await resetDb();
    counterId = (await makeStaff("counter1")).id;
    techId = (await prisma.staff.create({ data: { name: "t1", username: "t1", passwordHash: "x", roles: ["TECHNICIAN"] } })).id;
    const { t, q } = await quoteNeedingApproval();
    const [w, d] = await Promise.allSettled([withdrawQuote(q.id, techId, "pelanggan tarik balik"), decideQuote(q.token, "SETUJU", "60123456789")]);
    const after = await prisma.quote.findUniqueOrThrow({ where: { id: q.id } });
    const decided = d.status === "fulfilled" && d.value.changed;
    expect(w.status === "fulfilled" ? 1 : 0).toBe(decided ? 0 : 1);
    if (decided) {
      expect(after).toMatchObject({ decision: "SETUJU", decidedBy: "60123456789" });
      expect((await getTicket(t.id)).status).toBe("SEDANG_BAIKI");
    } else {
      expect(after.decidedBy?.startsWith("tarik:")).toBe(true);
      expect(await approvedExtrasSen(t.id)).toBe(0);
    }
  }
});

test("a decided quote cannot be withdrawn", async () => {
  const { q } = await quoteNeedingApproval();
  await decideQuote(q.token, "SETUJU", "60123456789");
  await expect(withdrawQuote(q.id, techId, "x")).rejects.toThrow("Sebut harga ini sudah diputuskan");
});
