import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { E2E_DATABASE_URL, E2E_STAFF_PASSWORD } from "./env";

test.describe.configure({ mode: "serial" });

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const PHONE = "012-345 6789";
const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });

test.beforeAll(async () => {
  await db.priceItem.deleteMany({ where: { brand: "Apple", model: "iPhone 13" } });
  await db.priceItem.createMany({
    data: [
      { brand: "Apple", model: "iPhone 13", repairType: "Tukar skrin", grade: null, priceSen: 25000, costSen: 12000, warrantyMonths: 3 },
      { brand: "Apple", model: "iPhone 13", repairType: "Tukar LCD", grade: "OLED", priceSen: 65000, costSen: 42000, warrantyMonths: 3 },
      { brand: "Apple", model: "iPhone 13", repairType: "Tukar LCD", grade: "INCELL", priceSen: 25000, costSen: 12000, warrantyMonths: 1 },
    ],
  });
});
test.afterAll(async () => {
  // price.spec expects an otherwise empty price list for these rows
  await db.priceItem.deleteMany({ where: { brand: "Apple", model: "iPhone 13" } });
  await db.$disconnect();
});

async function login(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Nama pengguna").fill(username);
  await page.getByLabel("Kata laluan").fill(password);
  await page.getByRole("button", { name: "Log masuk" }).click();
  await page.waitForURL((u) => u.pathname !== "/login");
  // The post-login redirect chain can still be in flight, so go to /ikrar explicitly.
  await page.goto("/ikrar");
  const box = page.getByRole("checkbox");
  if (await box.count()) {
    await box.check();
    await page.getByRole("button", { name: "Saya setuju" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/ikrar"));
  }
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

async function next(page: Page) {
  await page.getByRole("button", { name: "Seterusnya" }).click();
}

/** Steps 2..6 of /daftar after the phone step. */
async function fillRest(page: Page, opts: { name?: string; source?: string; pin?: string }) {
  if (opts.name !== undefined) await page.getByLabel("Nama", { exact: true }).fill(opts.name);
  if (opts.source) await page.getByLabel("Bagaimana anda mengetahui kami").selectOption(opts.source);
  await next(page);
  await page.getByLabel(/^Jenama/).selectOption("Apple");
  await expect(page.getByLabel(/^Model/).locator("option", { hasText: "iPhone 13" })).toHaveCount(1);
  await page.getByLabel(/^Model/).selectOption("iPhone 13");
  await page.getByLabel("Skrin pecah").check();
  await page.getByLabel("Tidak", { exact: true }).check();
  await next(page);
  await next(page); // alternatif: semua pilihan
  if (opts.pin) {
    await page.getByLabel("Lukis corak / PIN").check();
    await page.getByRole("tab", { name: "PIN" }).click();
    await page.getByLabel("PIN peranti").fill(opts.pin);
  } else {
    await page.getByLabel("Saya tak mahu beri").check();
  }
  await next(page);
  await page.getByLabel("Saya bersetuju data saya diproses untuk servis ini").check();
  await page.getByLabel("Saya setuju dengan terma di atas").check();
  await sign(page);
  await page.getByRole("button", { name: "Hantar" }).click();
}

async function enterPhone(page: Page, phone = PHONE) {
  await page.goto("/daftar");
  await page.getByLabel("Nombor telefon").fill(phone);
  await page.getByRole("button", { name: "Semak nombor" }).click();
  await expect(page.getByRole("button", { name: "Semak nombor" })).toHaveCount(0);
}

test("pelanggan baru: sumber wajib, kemudian nombor giliran", async ({ page }) => {
  await enterPhone(page);
  await next(page);
  await page.getByLabel("Nama", { exact: true }).fill("Ahmad Ali");
  await next(page);
  await expect(page.getByText("Sila pilih bagaimana anda mengetahui kami", { exact: true }).last()).toBeVisible();
  await fillRest(page, { source: "TT", pin: "4321" });
  await expect(page.getByTestId("queue")).toHaveText("Nombor giliran A001. Sila tunggu di kaunter.");
});

test("kaunter: 3 gambar diperlukan, tiket R-YYMM-0001, caj diagnosis RM 20.00, tiada margin", async ({ page }) => {
  await login(page, "kaunter1", E2E_STAFF_PASSWORD);
  await page.goto("/kaunter");
  await page.getByRole("link", { name: /A001/ }).click();
  await expect(page.getByText("Ahmad Ali").first()).toBeVisible();
  await expect(page.getByText("Margin")).toHaveCount(0);
  expect(await page.content()).not.toContain("Margin");
  await page.getByLabel(/Tukar skrin · RM 250\.00/).check();
  await page.getByLabel("Anggaran siap").fill("2026-12-20T17:00");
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
  await expect(save).toBeEnabled();
  await expect(page.getByTestId("fee-line")).toContainText("RM 20.00");
  await save.click();
  await expect(page.getByTestId("ticket-number")).toHaveText(/^R-\d{4}-0001$/);
  await expect(page.getByText("Tiket dihantar ke WhatsApp pelanggan")).toBeVisible();
  await expect(page.getByText("Caj diagnosis RM 20.00")).toBeVisible();
});

test("pelanggan lama: ucapan bertopeng, nama hanya selepas kod, amaran tiket aktif", async ({ page, request }) => {
  await enterPhone(page);
  await expect(page.getByText("Selamat kembali, A*** A***")).toBeVisible();
  expect(await page.content()).not.toContain("Ahmad");
  await page.getByRole("button", { name: "Hantar kod ke WhatsApp" }).click();
  await expect(page.getByLabel("Kod 6 digit")).toBeVisible();
  const readCode = async () => ((await (await request.get(`/api/e2e/otp?phone=${encodeURIComponent(PHONE)}`)).json()) as { code: string | null }).code;
  await expect.poll(readCode).toMatch(/^\d{6}$/);
  const code = (await readCode())!;
  await page.getByLabel("Kod 6 digit").fill("000000");
  await page.getByRole("button", { name: "Sahkan kod" }).click();
  await expect(page.getByText("Kod tidak sah")).toBeVisible();
  expect(await page.content()).not.toContain("Ahmad");
  await page.getByLabel("Kod 6 digit").fill(code);
  await page.getByRole("button", { name: "Sahkan kod" }).click();
  await expect(page.getByText(/Ahmad Ali/)).toBeVisible();
  await expect(page.getByText(/Anda sudah ada repair dalam proses: R-\d{4}-0001/)).toBeVisible();
  await next(page);
  await expect(page.getByLabel("Nama", { exact: true })).toHaveValue("Ahmad Ali");
  await fillRest(page, {});
  await expect(page.getByTestId("queue")).toHaveText("Nombor giliran A002. Sila tunggu di kaunter.");
});

test("kaunter: caj RM 10.00 untuk pelanggan lama; MANAGER nampak margin, COUNTER tidak", async ({ page, browser }) => {
  await login(page, "pengurus1", E2E_STAFF_PASSWORD);
  await page.goto("/kaunter");
  await page.getByRole("link", { name: /A002/ }).click();
  await expect(page.getByTestId("fee-line")).toContainText("RM 10.00");
  await expect(page.getByText("Pelanggan disahkan melalui kod WhatsApp")).toBeVisible();
  await expect(page.getByText("OLED · RM 650.00 · Jaminan 3 bulan")).toBeVisible();
  await expect(page.getByText("INCELL · RM 250.00 · Jaminan 1 bulan")).toBeVisible();
  await expect(page.getByText("Margin RM 230.00")).toBeVisible();
  const url = page.url();
  const ctx = await browser.newContext();
  const cp = await ctx.newPage();
  await login(cp, "kaunter1", E2E_STAFF_PASSWORD);
  await cp.goto(url);
  await expect(cp.getByText("OLED · RM 650.00 · Jaminan 3 bulan")).toBeVisible();
  expect(await cp.content()).not.toContain("Margin");
  await ctx.close();
});

test("tanpa kod: staf mesti sahkan secara bersemuka dan pautan dicatat", async ({ page }) => {
  await enterPhone(page);
  await next(page); // teruskan tanpa kod
  await fillRest(page, { name: "Ali (kaunter)" });
  await expect(page.getByTestId("queue")).toContainText("A003");
  await login(page, "kaunter1", E2E_STAFF_PASSWORD);
  await page.goto("/kaunter");
  await page.getByRole("link", { name: /A003/ }).click();
  await expect(page.getByText(/tidak mengesahkan kod/)).toBeVisible();
  await page.getByLabel("Anggaran siap").fill("2026-12-20T17:00");
  await page.getByRole("button", { name: "Semua OK" }).click();
  const input = page.getByTestId("photo-input");
  for (const n of ["a", "b", "c"]) await input.setInputFiles({ name: `${n}.png`, mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("3/3 gambar")).toBeVisible();
  await page.getByRole("button", { name: "Simpan tiket" }).click();
  await expect(page.getByText("Sahkan identiti pelanggan secara bersemuka dahulu")).toBeVisible();
  await page.getByLabel(/Saya sahkan identiti pelanggan secara bersemuka/).check();
  await page.getByRole("button", { name: "Simpan tiket" }).click();
  await expect(page.getByTestId("ticket-number")).toHaveText(/^R-\d{4}-0002$/);
  expect(await db.auditLog.count({ where: { action: "LINK_CUSTOMER_IN_PERSON" } })).toBe(1);
});

test("kiosk: kosongkan selepas 2 minit tidak aktif dan 10 saat selepas hantar", async ({ page }) => {
  await page.clock.install();
  await enterPhone(page, "019-888 7777");
  await page.getByLabel("Nombor telefon").fill("019-888 7777");
  await page.clock.fastForward(121_000);
  await expect(page.getByLabel("Nombor telefon")).toHaveValue("");

  await page.getByLabel("Nombor telefon").fill("019-888 7777");
  await page.getByRole("button", { name: "Semak nombor" }).click();
  await expect(page.getByRole("button", { name: "Semak nombor" })).toHaveCount(0);
  await next(page);
  await page.getByLabel("Nama", { exact: true }).fill("Kiosk Test");
  await fillRest(page, { source: "FB" });
  await expect(page.getByTestId("queue")).toBeVisible();
  await page.clock.fastForward(11_000);
  await expect(page.getByLabel("Nombor telefon")).toHaveValue("");
});
