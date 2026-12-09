import { test, expect, type Page, type Browser } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { E2E_DATABASE_URL, E2E_STAFF_PASSWORD, E2E_OWNER_PASSWORD, E2E_TV_TOKEN } from "./env";

/**
 * One day at the shop, end to end. WhatsApp goes through the dev server's FakeWhatsAppClient;
 * what it "sent" is read back from OutboundMessage rows. Phones, IMEI, model and name are unique
 * to this spec so it cannot collide with the others in the shared e2e database.
 */
test.describe.configure({ mode: "serial" });

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const PHONE = "017-333 1201";
const PHONE_N = "60173331201";
const ALT = "016-444 1202";
const ALT_N = "60164441202";
const IMEI = "490154203237518";
const MODEL = "iPhone 14 Plus";
const NAME = "Zulkifli Fullflow";
const REVIEW_URL = "https://g.page/r/e2e-full-flow/review";
const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
const day = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

let queueNo = "";
let ticketNo = "";
let ticketId = "";
let customerId = "";
let altQuoteLink = "";

async function login(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Nama pengguna").fill(username);
  await page.getByLabel("Kata laluan").fill(password);
  await page.getByRole("button", { name: "Log masuk" }).click();
  await page.waitForURL((u) => u.pathname !== "/login");
  await page.goto("/ikrar");
  const box = page.getByRole("checkbox");
  if (await box.count()) {
    await box.check();
    await page.getByRole("button", { name: "Saya setuju" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/ikrar"));
  }
}

async function staffPage(browser: Browser, username: string, password = E2E_STAFF_PASSWORD) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, username, password);
  return { ctx, page };
}

async function sign(page: Page) {
  const c = page.getByTestId("signature-canvas");
  await c.scrollIntoViewIfNeeded();
  const b = (await c.boundingBox())!;
  await page.mouse.move(b.x + 20, b.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + 100, b.y + 80, { steps: 5 });
  await page.mouse.up();
}

const next = (page: Page) => page.getByRole("button", { name: "Seterusnya" }).click();

/** Polls until `template` rows exist for the ticket, returning them. */
async function sentMessages(template: string, count: number) {
  await expect.poll(() => db.outboundMessage.count({ where: { ticketId, template, status: "SENT" } }), { timeout: 15_000 }).toBe(count);
  return db.outboundMessage.findMany({ where: { ticketId, template }, orderBy: { createdAt: "asc" } });
}

async function addPhotos(page: Page, n: number) {
  const input = page.getByTestId("photo-input");
  for (let i = 0; i < n; i++) await input.setInputFiles({ name: `p${i}.png`, mimeType: "image/png", buffer: PNG });
  await expect(page.getByText(`${n}/3 gambar`)).toBeVisible();
}

test.beforeAll(async () => {
  // A known-empty queue for today, so this flow's number is the only one waiting.
  await db.queueEntry.deleteMany({ where: { day } });
  await db.queueCounter.deleteMany({ where: { day } });
  await db.priceItem.deleteMany({ where: { brand: "Apple", model: MODEL } });
  await db.priceItem.create({ data: { brand: "Apple", model: MODEL, repairType: "Tukar skrin", grade: null, priceSen: 25000, costSen: 12000, warrantyMonths: 3 } });
});
test.afterAll(async () => {
  // Needed because specs share one e2e DB and run alphabetically (full-flow before login):
  // login.spec expects the owner to still have to accept the pledge; undo the pledge this spec's owner login recorded.
  await db.staff.updateMany({ where: { username: "owner" }, data: { privacyPledgedAt: null } });
  await db.priceItem.deleteMany({ where: { brand: "Apple", model: MODEL } });
  await db.$disconnect();
});

test("pelanggan daftar sendiri dengan nombor alternatif dan dapat nombor giliran", async ({ page }) => {
  await page.goto("/daftar");
  await page.getByLabel("Nombor telefon").fill(PHONE);
  await page.getByRole("button", { name: "Semak nombor" }).click();
  await expect(page.getByRole("button", { name: "Semak nombor" })).toHaveCount(0);
  await next(page);
  await page.getByLabel("Nama", { exact: true }).fill(NAME);
  await page.getByLabel("Bagaimana anda mengetahui kami").selectOption("IG");
  await next(page);
  await page.getByLabel(/^Jenama/).selectOption("Apple");
  await expect(page.getByLabel(/^Model/).locator("option", { hasText: MODEL })).toHaveCount(1);
  await page.getByLabel(/^Model/).selectOption(MODEL);
  await page.getByLabel("Skrin pecah").check();
  await page.getByLabel("Tidak", { exact: true }).check();
  await next(page);
  await page.getByLabel("Nombor alternatif (pilihan)").fill(ALT);
  await page.getByLabel("Hubungan (cth. isteri, abang)").fill("isteri");
  await next(page);
  await page.getByLabel("Lukis corak / PIN").check();
  await page.getByRole("tab", { name: "PIN" }).click();
  await page.getByLabel("PIN peranti").fill("2468");
  await next(page);
  await page.getByLabel("Saya bersetuju data saya diproses untuk servis ini").check();
  await page.getByLabel("Saya setuju dengan terma di atas").check();
  await sign(page);
  await page.getByRole("button", { name: "Hantar" }).click();
  const q = page.getByTestId("queue");
  await expect(q).toHaveText(/^Nombor giliran A\d{3}\. Sila tunggu di kaunter\.$/);
  queueNo = /A\d{3}/.exec((await q.textContent()) ?? "")![0];
});

test("nombor giliran muncul di TV, kaunter panggil, TV tunjuk nombor dipanggil", async ({ browser }) => {
  const tvCtx = await browser.newContext();
  const tv = await tvCtx.newPage();
  await tv.goto(`/tv?k=${E2E_TV_TOKEN}`);
  await expect(tv.getByTestId("tv-next")).toContainText(queueNo, { timeout: 15_000 });

  const { ctx, page } = await staffPage(browser, "kaunter1");
  await page.goto("/kaunter/giliran");
  await page.getByRole("button", { name: "Panggil seterusnya" }).click();
  await expect(page.getByRole("status")).toHaveText(`Memanggil ${queueNo}`);
  await expect(tv.getByTestId("tv-serving")).toHaveText(queueNo, { timeout: 15_000 });
  await ctx.close();
  await tvCtx.close();
});

test("kaunter sahkan dengan 3 gambar: byfix_diterima ke nombor utama dan alternatif", async ({ browser }) => {
  const { ctx, page } = await staffPage(browser, "kaunter1");
  await page.goto("/kaunter");
  await page.getByRole("link", { name: new RegExp(queueNo) }).click();
  await expect(page.getByRole("heading", { name: `Giliran ${queueNo}` })).toBeVisible();
  await expect(page.getByText(NAME).first()).toBeVisible();
  await expect(page.getByText(/No\. alternatif/)).toBeVisible();
  await page.getByLabel(/Tukar skrin · RM 250\.00/).check();
  await page.getByLabel("Anggaran siap").fill("2026-12-20T17:00");
  await page.getByLabel("IMEI (15 digit)").fill(IMEI);
  await page.getByRole("button", { name: "Semua OK" }).click();
  await page.getByLabel("Juruteknik").selectOption({ label: "Teknik Satu" });
  const save = page.getByRole("button", { name: "Simpan tiket" });
  const input = page.getByTestId("photo-input");
  await input.setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await input.setInputFiles({ name: "b.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("2/3 gambar")).toBeVisible();
  await expect(save).toBeDisabled();
  await input.setInputFiles({ name: "c.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("3/3 gambar")).toBeVisible();
  await save.click();
  await expect(page.getByTestId("ticket-number")).toHaveText(/^R-\d{4}-\d{4}$/);
  ticketNo = (await page.getByTestId("ticket-number").textContent())!.trim();
  await ctx.close();

  const t = await db.ticket.findUniqueOrThrow({ where: { number: ticketNo }, include: { customer: true } });
  ticketId = t.id;
  customerId = t.customerId;
  expect(t.customer.phone).toBe(PHONE_N);
  expect(t.altPhone).toBe(ALT_N);
  expect(t.status).toBe("DITERIMA");
  expect(await db.ticketPhoto.count({ where: { ticketId, phase: "BEFORE" } })).toBe(3);

  const msgs = await sentMessages("byfix_diterima", 2);
  expect(msgs.map((m) => m.toPhone).sort()).toEqual([ALT_N, PHONE_N].sort());
  expect((msgs[0]!.params as string[])[1]).toBe(ticketNo);
});

test("teknik: diagnosis, sebut harga RM80, nombor alternatif lulus melalui pautannya sendiri", async ({ browser }) => {
  const { ctx, page } = await staffPage(browser, "teknik1");
  await page.goto(`/tiket/${ticketId}`);
  await page.getByRole("button", { name: "Diagnosis" }).click();
  await expect(page.getByText("Diagnosis", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Lihat password" }).click();
  await expect(page.getByText("PIN: 2468")).toBeVisible();

  await page.getByRole("button", { name: "Bateri kembung" }).click();
  await page.getByLabel("Harga 1 (RM)").fill("80");
  await page.getByRole("button", { name: "Hantar sebut harga" }).click();
  await expect(page.getByText("Sebut harga dihantar")).toBeVisible();
  await ctx.close();
  expect((await db.ticket.findUniqueOrThrow({ where: { id: ticketId } })).status).toBe("MENUNGGU_KELULUSAN");

  const msgs = await sentMessages("byfix_kelulusan", 2);
  const toAlt = msgs.find((m) => m.toPhone === ALT_N)!;
  const toPrimary = msgs.find((m) => m.toPhone === PHONE_N)!;
  expect(toAlt).toBeDefined();
  const altParams = toAlt.params as string[];
  const primaryParams = toPrimary.params as string[];
  expect(altParams[2]).toBe("RM 330.00");
  expect(altParams[3]).not.toBe(primaryParams[3]); // each number has its own signed link
  altQuoteLink = new URL(altParams[3]!, "http://localhost").pathname + new URL(altParams[3]!, "http://localhost").search;

  const cctx = await browser.newContext();
  const cust = await cctx.newPage();
  await cust.goto(altQuoteLink);
  await expect(cust.getByText("Harga asal RM 250.00")).toBeVisible();
  await expect(cust.getByText("RM 330.00")).toBeVisible();
  await cust.getByRole("button", { name: /^SETUJU/ }).click();
  await expect(cust.getByText("Anda telah bersetuju")).toBeVisible();
  await cctx.close();

  const quote = await db.quote.findFirstOrThrow({ where: { ticketId } });
  expect(quote.decision).toBe("SETUJU");
  expect(quote.decidedBy).toBe(ALT_N);
  expect((await db.ticket.findUniqueOrThrow({ where: { id: ticketId } })).status).toBe("SEDANG_BAIKI");
});

test("QC, 3 gambar SELEPAS, siap diambil (byfix_siap), bayaran, selesai (byfix_selesai)", async ({ browser }) => {
  const { ctx, page } = await staffPage(browser, "teknik1");
  await page.goto(`/tiket/${ticketId}`);
  await page.getByRole("button", { name: "QC", exact: true }).click();
  await expect(page.getByRole("button", { name: "Siap diambil" })).toBeDisabled();
  await page.getByRole("button", { name: "Semua OK" }).click();
  await page.getByRole("button", { name: "Simpan semakan" }).click();
  await expect(page.getByText("Semakan selepas repair disimpan")).toBeVisible();
  await addPhotos(page, 3);
  await page.getByRole("button", { name: "Simpan gambar SELEPAS" }).click();
  await expect(page.getByText("SELEPAS (3/3)")).toBeVisible();
  await page.getByRole("button", { name: "Siap diambil" }).click();
  await expect(page.getByRole("heading", { name: "Rekod bayaran" })).toBeVisible();

  const siap = await sentMessages("byfix_siap", 2);
  expect(siap.map((m) => m.toPhone).sort()).toEqual([ALT_N, PHONE_N].sort());
  expect((siap[0]!.params as string[])[2]).toBe("RM 330.00");

  await page.getByLabel("Jumlah dibayar (RM)").fill("330");
  await page.getByRole("button", { name: "Rekod bayaran" }).click();
  await expect(page.getByText("Bayaran direkod")).toBeVisible();
  // Recording the payment closes the ticket: no separate "Selesai" step.
  await expect(page.getByText("Tiada perubahan status lagi")).toBeVisible();
  await expect(page.getByRole("button", { name: "Lihat password" })).toHaveCount(0);
  await ctx.close();

  const t = await db.ticket.findUniqueOrThrow({ where: { id: ticketId } });
  expect(t.status).toBe("SELESAI");
  expect(t.secretSealed).toBeNull();
  expect(t.warrantyEndsAt).not.toBeNull();

  const done = await sentMessages("byfix_selesai", 2);
  expect(done.map((m) => m.toPhone).sort()).toEqual([ALT_N, PHONE_N].sort());
  const p = done[0]!.params as string[];
  expect(p[0]).toBe(ticketNo);
  expect(p[1]).toBe("RM 330.00");
  expect(p[4]).toBe(REVIEW_URL);
});

test("halaman status: kad waranti; profil pelanggan: jumlah dibelanja; eksport PDF pemilik", async ({ page, browser }) => {
  const t = await db.ticket.findUniqueOrThrow({ where: { id: ticketId } });
  await page.goto(`/t/${t.statusToken}`);
  await expect(page.getByTestId("status")).toHaveText("Selesai");
  await expect(page.getByText(/Jaminan 3 bulan · sah hingga/)).toBeVisible();

  const { ctx, page: owner } = await staffPage(browser, "owner", E2E_OWNER_PASSWORD);
  await owner.goto(`/pelanggan/${customerId}`);
  await expect(owner.getByRole("heading", { name: NAME })).toBeVisible();
  await expect(owner.getByTestId("total-spent")).toHaveText("RM 330.00");

  const pdf = await owner.request.get(`/pelanggan/${customerId}/data/export?format=pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect((await pdf.body()).subarray(0, 4).toString("latin1")).toBe("%PDF");
  expect(await db.auditLog.count({ where: { action: "customer.export", targetId: customerId } })).toBe(1);
  await ctx.close();
});
