import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { E2E_DATABASE_URL } from "./env";

const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
const TOKEN = "statuspage-token-abcdefghij123";
const staffId = async () => (await db.staff.findFirstOrThrow({ where: { username: "teknik1" } })).id;

test.beforeAll(async () => {
  const customer = await db.customer.create({ data: { phone: "60197770001", name: "Aminah binti Ali", source: "TT", address: "Rahsia Jalan 1", email: "rahsia@example.com" } });
  const id = await staffId();
  const t = await db.ticket.create({
    data: {
      number: "R-2612-9014",
      statusToken: TOKEN,
      customerId: customer.id,
      brand: "Apple",
      model: "iPhone 11",
      imei: "356938035647518",
      problems: ["Skrin pecah"],
      agreedSen: 25000,
      depositSen: 5000,
      warrantyMonths: 3,
      status: "SEDANG_BAIKI",
      assignedTechId: id,
      counterStaffId: id,
      etaDone: new Date(Date.now() + 3 * 86400_000),
      checklist: {},
      termsAcceptedAt: new Date(),
      signatureKey: "sig/x.png",
    },
  });
  await db.ticketNote.create({ data: { ticketId: t.id, staffId: id, body: "CATATAN-STAF-RAHSIA" } }).catch(() => undefined);
});

test("halaman status pelanggan", async ({ page }) => {
  const res = await page.goto(`/t/${TOKEN}`);
  expect(res?.headers()["x-robots-tag"]).toContain("noindex");
  expect(res?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(page.getByText("R-2612-9014")).toBeVisible();
  await expect(page.getByTestId("status")).toHaveText("Sedang baiki");
  await expect(page.getByText("•••••••••••7518")).toBeVisible();
  await expect(page.getByText("Hai Aminah")).toBeVisible();
  const body = await page.content();
  for (const secret of ["60197770001", "Rahsia Jalan", "rahsia@example.com", "CATATAN-STAF-RAHSIA", "356938035647518", "binti"]) {
    expect(body).not.toContain(secret);
  }
  await expect(page.getByText("RM 250.00")).toBeVisible();
});

test("token tidak dikenali", async ({ page }) => {
  for (const tok of ["rawak-token-yang-tidak-wujud-1234", "pendek"]) {
    const res = await page.goto(`/t/${tok}`);
    expect(res?.status()).toBe(404);
    await expect(page.getByText("Tiket tidak dijumpai")).toBeVisible();
  }
});

async function make(n: number, over: Record<string, unknown> = {}) {
  const customer = await db.customer.create({ data: { phone: `6019888${String(n).padStart(4, "0")}`, name: "Siti Nur", source: "TT" } });
  const id = await staffId();
  return db.ticket.create({
    data: {
      number: `R-2612-92${String(n).padStart(2, "0")}`,
      statusToken: `statuspage-extra-token-${n}-abcdefgh`,
      customerId: customer.id,
      brand: "Samsung",
      model: "Galaxy-RAHSIA-MODEL",
      problems: ["Bateri"],
      agreedSen: 10000,
      warrantyMonths: 3,
      status: "SEDANG_BAIKI",
      assignedTechId: id,
      counterStaffId: id,
      etaDone: new Date(Date.now() + 86400_000),
      checklist: {},
      termsAcceptedAt: new Date(),
      signatureKey: "sig/x.png",
      ...over,
    },
  });
}

test("DIBATALKAN: status sahaja", async ({ page }) => {
  await make(1, { status: "DIBATALKAN" });
  await page.goto("/t/statuspage-extra-token-1-abcdefgh");
  await expect(page.getByTestId("status")).toHaveText("Dibatalkan");
  const body = await page.content();
  expect(body).not.toContain("R-2612-9201");
  expect(body).not.toContain("Galaxy-RAHSIA-MODEL");
  expect(body).toContain("Masjid Tanah");
});

test("jaminan tamat: tiada gambar; gambar sebut harga tidak dipaparkan", async ({ page }) => {
  const t = await make(2, { status: "SELESAI", warrantyEndsAt: new Date(Date.now() - 86400_000) });
  await db.ticketPhoto.create({ data: { ticketId: t.id, phase: "BEFORE", storageKey: "before/e2e/x.jpg" } });
  await page.goto("/t/statuspage-extra-token-2-abcdefgh");
  await expect(page.getByTestId("status")).toHaveText("Selesai");
  await expect(page.locator("img")).toHaveCount(0);

  const t3 = await make(3);
  await db.ticketPhoto.createMany({
    data: [
      { ticketId: t3.id, phase: "BEFORE", storageKey: "before/e2e/b.jpg" },
      { ticketId: t3.id, phase: "AFTER", storageKey: "after/e2e/a.jpg" },
    ],
  });
  await db.quote.create({
    data: { ticketId: t3.id, token: "quote-token-media-abcdefghij", items: [{ label: "x", priceSen: 1 }], extraSen: 1, mediaKeys: ["quote/e2e/q.jpg"], autoApproved: true },
  });
  await page.goto("/t/statuspage-extra-token-3-abcdefgh");
  await expect(page.locator("img")).toHaveCount(2);
  const html = await page.content();
  expect(html).toContain("before/e2e/b.jpg");
  expect(html).toContain("after/e2e/a.jpg");
  expect(html).not.toContain("quote/e2e/q.jpg");
});

test("Menunggu kelulusan: pautan /q/", async ({ page }) => {
  const t = await make(4, { status: "MENUNGGU_KELULUSAN" });
  await db.quote.create({
    data: { ticketId: t.id, token: "quote-token-pending-abcdefgh", items: [{ label: "x", priceSen: 5000 }], extraSen: 5000, mediaKeys: [] },
  });
  await page.goto("/t/statuspage-extra-token-4-abcdefgh");
  const href = await page.getByRole("link", { name: "Lihat dan luluskan" }).getAttribute("href");
  // Unsigned: the shared status page never carries a number-bound approval link (final review I3).
  expect(href).toBe("/q/quote-token-pending-abcdefgh");
});

const paySection = (page: import("@playwright/test").Page) =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: "Bayaran" }) });

test("selepas bayaran: Telah dibayar dan baki RM 0.00", async ({ page }) => {
  const t = await make(5, { status: "SELESAI", depositSen: 2000, paymentSen: 8000, paidAt: new Date(), warrantyEndsAt: new Date(Date.now() + 90 * 86400_000) });
  const id = await staffId();
  await db.statusEvent.createMany({
    data: [
      { ticketId: t.id, from: "QC", to: "SIAP_DIAMBIL", staffId: id },
      { ticketId: t.id, from: "SIAP_DIAMBIL", to: "SELESAI", staffId: id },
    ],
  });
  await page.goto("/t/statuspage-extra-token-5-abcdefgh");
  const pay = paySection(page);
  await expect(pay).toContainText(/Harga dipersetujui\s*RM 100\.00/);
  await expect(pay).toContainText(/Telah dibayar\s*RM 100\.00/);
  await expect(pay).toContainText(/Baki\s*RM 0\.00/);
  await expect(pay).not.toContainText("Yuran diagnosis");
});

test("tidak dapat dibaiki lalu selesai: yuran diagnosis sahaja, bukan harga repair", async ({ page }) => {
  const t = await make(6, { status: "SELESAI", agreedSen: 25000, paymentSen: 2000, paidAt: new Date() });
  const id = await staffId();
  await db.statusEvent.createMany({
    data: [
      { ticketId: t.id, from: "DIAGNOSIS", to: "TIDAK_DAPAT_DIBAIKI", staffId: id },
      { ticketId: t.id, from: "TIDAK_DAPAT_DIBAIKI", to: "SELESAI", staffId: id },
    ],
  });
  await page.goto("/t/statuspage-extra-token-6-abcdefgh");
  const pay = paySection(page);
  await expect(pay).toContainText(/Yuran diagnosis\s*RM 20\.00/);
  await expect(pay).toContainText(/Telah dibayar\s*RM 20\.00/);
  await expect(pay).toContainText(/Baki\s*RM 0\.00/);
  await expect(pay).not.toContainText("Harga dipersetujui");
  await expect(pay).not.toContainText("RM 250.00");
});
