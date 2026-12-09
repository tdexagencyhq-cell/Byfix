import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { E2E_DATABASE_URL, E2E_STAFF_PASSWORD } from "./env";

test.describe.configure({ mode: "serial" });
const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });

async function login(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Nama pengguna").fill(username);
  await page.getByLabel("Kata laluan").fill(E2E_STAFF_PASSWORD);
  await page.getByRole("button", { name: "Log masuk" }).click();
  await page.waitForURL((u) => u.pathname !== "/login");
  await page.goto("/ikrar");
  const box = page.getByRole("checkbox");
  if (await box.count()) {
    await box.check();
    await page.getByRole("button", { name: "Saya setuju" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/ikrar"));
  }
  await page.goto("/");
}

test.beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE TABLE "Ticket" CASCADE');
  await db.$executeRawUnsafe('TRUNCATE TABLE "Conversation" CASCADE');
});
test.afterAll(() => db.$disconnect());

test("tanpa sesi, / menghala ke /login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});

test("tiada apa tertunggak: Semua beres hari ini", async ({ page }) => {
  await login(page, "pengurus1");
  await expect(page.getByRole("heading", { name: /^Selamat (pagi|petang|malam), Pengurus Satu/ })).toBeVisible();
  await expect(page.getByText("Semua beres hari ini ✓")).toBeVisible();
  await expect(page.getByText("Diterima hari ini")).toBeVisible();
});

test("pengurus: 1 fon siap belum diambil membuka /papan?filter=siap", async ({ page }) => {
  const tech = await db.staff.findUniqueOrThrow({ where: { username: "teknik1" } });
  const customer = await db.customer.create({ data: { phone: "60199001234", name: "Pelanggan Siap", source: "TT" } });
  await db.ticket.create({
    data: {
      number: "R-2612-9801", statusToken: "tok-dash-1", customerId: customer.id, brand: "Apple", model: "iPhone 13",
      problems: ["Skrin"], warrantyMonths: 3, assignedTechId: tech.id, counterStaffId: tech.id,
      etaDone: new Date(Date.now() + 86400_000), checklist: {}, termsAcceptedAt: new Date(), signatureKey: "sig/x.png",
      status: "SIAP_DIAMBIL",
    },
  });
  await login(page, "pengurus1");
  await page.getByRole("link", { name: "1 fon siap belum diambil" }).click();
  await expect(page).toHaveURL(/\/papan\?filter=siap/);
  await expect(page.getByRole("button", { name: "Siap diambil", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Buka tiket R-2612-9801" })).toBeVisible();
});
