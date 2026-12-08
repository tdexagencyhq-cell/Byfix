import { test, expect, type Page } from "@playwright/test";
import { E2E_OWNER_PASSWORD } from "./env";

test.describe.configure({ mode: "serial" });

async function login(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Nama pengguna").fill(username);
  await page.getByLabel("Kata laluan").fill(password);
  await page.getByRole("button", { name: "Log masuk" }).click();
}

async function ikrar(page: Page) {
  if (/\/ikrar/.test(page.url())) {
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Saya setuju" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/ikrar"));
  }
}

test("owner import CSV dan lihat margin; juruteknik tiada akses", async ({ page, browser }) => {
  await login(page, "owner", E2E_OWNER_PASSWORD);
  await page.waitForURL((u) => u.pathname !== "/login");
  await page.goto("/harga");
  await ikrar(page);
  await page.goto("/harga");
  await page.locator('input[type="file"]').setInputFiles({
    name: "harga.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Jenama,Model,Repair,Gred,Harga,Kos\nApple,iPhone 13,Tukar skrin,OLED,650,420\nApple,iPhone 13,Tukar skrin,INCELL,250,120\n",
    ),
  });
  await expect(page.getByRole("table", { name: "Pratonton" })).toBeVisible();
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByText("2 baru, 0 dikemas kini, 0 ralat")).toBeVisible();

  await page.goto("/harga?brand=Apple");
  const oled = page.getByRole("row").filter({ hasText: "OLED" });
  await expect(oled.getByText("RM 230.00")).toBeVisible();
  const incell = page.getByRole("row").filter({ hasText: "INCELL" });
  await expect(incell.getByText("RM 130.00")).toBeVisible();

  // inline edit
  await oled.getByLabel("Harga").fill("700");
  await oled.getByRole("button", { name: "Simpan" }).click();
  await expect(page.getByRole("row").filter({ hasText: "OLED" }).getByText("RM 280.00")).toBeVisible();

  // technician is forbidden
  await page.goto("/staf");
  await page.getByLabel("Nama", { exact: true }).fill("Tek");
  await page.getByLabel("Nama pengguna").fill("tek8");
  await page.getByLabel("Kata laluan").fill("tek8-pass-123");
  await page.getByLabel("Juruteknik").check();
  await page.getByRole("button", { name: "Tambah staf" }).click();
  await expect(page.getByRole("row", { name: /Tek/ })).toBeVisible();

  const ctx = await browser.newContext();
  const tek = await ctx.newPage();
  await login(tek, "tek8", "tek8-pass-123");
  await tek.waitForURL((u) => u.pathname !== "/login");
  await tek.goto("/harga");
  await ikrar(tek);
  await tek.goto("/harga");
  await expect(tek.getByText("Tiada akses")).toBeVisible();
  await ctx.close();
});
