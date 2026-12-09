import { test, expect, type Page } from "@playwright/test";
import { E2E_OWNER_PASSWORD } from "./env";

test.describe.configure({ mode: "serial" });

const IKRAR =
  "Saya tidak akan membuka aplikasi, gambar atau mesej peribadi pelanggan, dan tidak akan mendedahkan data pelanggan kepada sesiapa.";

async function login(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Nama pengguna").fill(username);
  await page.getByLabel("Kata laluan").fill(password);
  await page.getByRole("button", { name: "Log masuk" }).click();
}

async function acceptIkrar(page: Page) {
  await expect(page).toHaveURL(/\/ikrar/);
  await expect(page.getByText(IKRAR)).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Saya setuju" }).click();
}

test("kata laluan salah menunjukkan ralat", async ({ page }) => {
  await login(page, "owner", "salah-salah");
  await expect(page.getByText("Nama pengguna atau kata laluan salah")).toBeVisible();
});

test("had cubaan log masuk selepas 5 kali salah", async ({ page }) => {
  for (let i = 0; i < 5; i++) {
    await login(page, "pengguna-hantu", "salah-salah");
    await expect(page.getByText("Nama pengguna atau kata laluan salah")).toBeVisible();
  }
  await login(page, "pengguna-hantu", "salah-salah");
  await expect(page.getByText("Terlalu banyak cubaan, cuba lagi sebentar")).toBeVisible();
});

test("halaman staf memerlukan log masuk", async ({ page }) => {
  await page.goto("/papan");
  await expect(page).toHaveURL(/\/login/);
});

test("owner mesti terima ikrar, cipta staf Siti, Siti dihadkan mengikut peranan", async ({ page }) => {
  await login(page, "owner", E2E_OWNER_PASSWORD);
  await acceptIkrar(page);
  await expect(page).toHaveURL(/\/papan/);
  await expect(page.getByRole("link", { name: "Papan Tiket" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Staf" })).toBeVisible();

  await page.getByRole("link", { name: "Staf" }).click();
  await page.getByLabel("Nama", { exact: true }).fill("Siti");
  await page.getByLabel("Nama pengguna").fill("siti");
  await page.getByLabel("Kata laluan").fill("pendek");
  await page.getByLabel("Pentadbir Sosial").check();
  await page.getByRole("button", { name: "Tambah staf" }).click();
  await expect(page.getByText("Kata laluan sekurang-kurangnya 8 aksara")).toBeVisible();

  await page.getByLabel("Kata laluan").fill("siti-pass-123");
  await page.getByRole("button", { name: "Tambah staf" }).click();
  await expect(page.getByRole("row", { name: /Siti/ })).toBeVisible();

  await page.getByRole("button", { name: "Log keluar" }).click();
  await expect(page).toHaveURL(/\/login/);

  await login(page, "siti", "siti-pass-123");
  await acceptIkrar(page);
  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("link", { name: "Inbox" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Kaunter" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Staf" })).toHaveCount(0);

  await page.goto("/kaunter");
  await expect(page.getByText("Tiada akses")).toBeVisible();
  await page.goto("/staf");
  await expect(page.getByText("Tiada akses")).toBeVisible();
});

test("staf dinyahaktif tidak boleh log masuk", async ({ page }) => {
  await login(page, "owner", E2E_OWNER_PASSWORD);
  await expect(page).toHaveURL(/\/papan/); // ikrar sudah diterima
  await page.goto("/staf");
  const row = page.getByRole("row", { name: /Siti/ });
  await row.getByRole("button", { name: "Nyahaktif" }).click();
  await expect(row.getByText("Tidak aktif")).toBeVisible();
  await page.getByRole("button", { name: "Log keluar" }).click();
  await expect(page).toHaveURL(/\/login/);

  await login(page, "siti", "siti-pass-123");
  await expect(page.getByText("Nama pengguna atau kata laluan salah")).toBeVisible();
});

test("sesi staf yang sedang aktif terputus selepas dinyahaktif; nama pengguna tidak sensitif huruf", async ({ browser }) => {
  const ownerCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  await login(owner, "owner", E2E_OWNER_PASSWORD);
  await expect(owner).toHaveURL(/\/papan/);
  await owner.goto("/staf");
  await owner.getByLabel("Nama", { exact: true }).fill("Joko");
  await owner.getByLabel("Nama pengguna").fill("Joko");
  await owner.getByLabel("Kata laluan").fill("joko-pass-123");
  await owner.getByLabel("Juruteknik").check();
  await owner.getByRole("button", { name: "Tambah staf" }).click();
  await expect(owner.getByRole("row", { name: /Joko/ })).toBeVisible();

  // duplicate differing only by case is rejected
  await owner.getByLabel("Nama", { exact: true }).fill("Joko 2");
  await owner.getByLabel("Nama pengguna").fill("JOKO");
  await owner.getByLabel("Kata laluan").fill("joko-pass-456");
  await owner.getByLabel("Juruteknik").check();
  await owner.getByRole("button", { name: "Tambah staf" }).click();
  await expect(owner.getByText("Nama pengguna sudah digunakan")).toBeVisible();

  const jokoCtx = await browser.newContext();
  const joko = await jokoCtx.newPage();
  await login(joko, "JOKO", "joko-pass-123");
  await acceptIkrar(joko);
  await expect(joko.getByRole("navigation")).toBeVisible();

  await owner.getByRole("row", { name: /Joko$|Joko / }).first().getByRole("button", { name: "Nyahaktif" }).click();
  await expect(owner.getByRole("row", { name: /Joko/ }).first().getByText("Tidak aktif")).toBeVisible();

  await joko.goto("/pelanggan");
  await expect(joko).toHaveURL(/\/login/);
  await ownerCtx.close();
  await jokoCtx.close();
});

test("pemilik aktifkan semula dan set semula kata laluan Siti; sesi lama tamat; Siti wajib tukar kata laluan", async ({ browser }) => {
  const ownerCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  owner.on("dialog", (d) => void d.accept());
  await login(owner, "owner", E2E_OWNER_PASSWORD);
  await expect(owner).toHaveURL(/\/papan/);
  await owner.goto("/staf");
  const row = owner.getByRole("row", { name: /Siti/ });
  await row.getByRole("button", { name: "Aktifkan semula" }).click();
  await expect(row.getByText("Aktif", { exact: true })).toBeVisible();

  const sitiCtx = await browser.newContext();
  const siti = await sitiCtx.newPage();
  await login(siti, "siti", "siti-pass-123");
  await expect(siti.getByRole("navigation")).toBeVisible();

  await row.getByRole("button", { name: "Set semula kata laluan" }).click();
  const temp = (await owner.getByTestId("temp-password").textContent())!.trim();
  expect(temp.length).toBeGreaterThanOrEqual(16);

  // the session Siti already had is ended by the reset
  await siti.goto("/inbox");
  await expect(siti).toHaveURL(/\/login/);
  await login(siti, "siti", "siti-pass-123");
  await expect(siti.getByText("Nama pengguna atau kata laluan salah")).toBeVisible();

  await login(siti, "siti", temp);
  await expect(siti).toHaveURL(/\/kata-laluan/);
  await siti.goto("/inbox");
  await expect(siti).toHaveURL(/\/kata-laluan/);
  await siti.getByLabel("Kata laluan semasa").fill(temp);
  await siti.getByLabel("Kata laluan baharu (sekurang-kurangnya 10 aksara)").fill("siti-baharu-123");
  await siti.getByLabel("Sahkan kata laluan baharu").fill("siti-baharu-123");
  await siti.getByRole("button", { name: "Tukar kata laluan" }).click();
  await expect(siti.getByRole("navigation")).toBeVisible();
  await siti.goto("/inbox");
  await expect(siti).toHaveURL(/\/inbox/);
  await ownerCtx.close();
  await sitiCtx.close();
});
