import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { E2E_DATABASE_URL, E2E_STAFF_PASSWORD } from "./env";

const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
const lastNumber = "R-2612-9602";
let lastId = "";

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
}

test.beforeAll(async () => {
  const staff = await db.staff.findFirstOrThrow({ where: { username: "teknik1" } });
  const customer = await db.customer.create({ data: { phone: "60127654321", name: "Ali CRM", source: "TT" } });
  const base = {
    customerId: customer.id, brand: "Apple", model: "iPhone 12", problems: ["Skrin pecah"], warrantyMonths: 3,
    assignedTechId: staff.id, counterStaffId: staff.id, etaDone: new Date(Date.now() + 3 * 86400_000),
    checklist: {}, termsAcceptedAt: new Date(), signatureKey: "sig/x.png",
  };
  await db.ticket.create({ data: { ...base, number: "R-2612-9601", statusToken: "tok-crm-9601-abcdefghijklmnop", status: "SELESAI", paymentSen: 25000, agreedSen: 25000 } });
  const t = await db.ticket.create({ data: { ...base, number: lastNumber, statusToken: "tok-crm-9602-abcdefghijklmnop", status: "DIAGNOSIS" } });
  lastId = t.id;
});

test("carian, profil, tag dan nombor tiket", async ({ page }) => {
  await login(page, "kaunter1");
  await page.goto("/papan");
  const search = page.getByRole("searchbox", { name: "Carian global" });
  await search.fill("012-765 4321");
  await search.press("Enter");
  await page.getByRole("region", { name: "Keputusan carian" }).getByRole("link", { name: /Ali CRM/ }).click();
  await expect(page.getByRole("heading", { name: "Ali CRM" })).toBeVisible();
  await expect(page.getByTestId("visit-count")).toHaveText("2");
  await expect(page.getByTestId("total-spent")).toHaveText("RM 250.00");

  await page.getByRole("button", { name: "+ VIP" }).click();
  await expect(page.getByRole("list", { name: "Tag pelanggan" }).getByText("VIP")).toBeVisible();

  await page.goto(`/tiket/${lastId}`);
  await expect(page.getByLabel("Tag pelanggan").getByText("VIP")).toBeVisible();

  await page.goto("/papan");
  await page.getByRole("searchbox", { name: "Carian global" }).fill(lastNumber);
  await page.getByRole("searchbox", { name: "Carian global" }).press("Enter");
  await expect(page).toHaveURL(new RegExp(`/tiket/${lastId}`));
  await expect(page.getByRole("heading", { name: lastNumber })).toBeVisible();

  expect(await db.auditLog.count({ where: { action: "customer.view" } })).toBeGreaterThanOrEqual(1);
});

test("pembetulan profil (PDPA): pengurus boleh, kaunter tidak", async ({ page, browser }) => {
  const c = await db.customer.findUniqueOrThrow({ where: { phone: "60127654321" } });
  await login(page, "kaunter1");
  await page.goto(`/pelanggan/${c.id}`);
  await expect(page.getByRole("heading", { name: "Ali CRM" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Betulkan profil" })).toHaveCount(0);

  const ctx = await browser.newContext();
  const mgr = await ctx.newPage();
  await login(mgr, "pengurus1");
  await mgr.goto(`/pelanggan/${c.id}`);
  await mgr.getByRole("button", { name: "Betulkan profil" }).click();
  await mgr.getByLabel("Alamat").fill("No 9 Jalan Betul");
  await mgr.getByLabel("E-mel").fill("bukan-emel");
  await mgr.getByRole("button", { name: "Simpan profil" }).click();
  await expect(mgr.getByText("Emel tidak sah")).toBeVisible();
  await mgr.getByLabel("E-mel").fill("ali.crm@example.com");
  await mgr.getByRole("button", { name: "Simpan profil" }).click();
  await expect(mgr.getByText("Profil dikemas kini")).toBeVisible();
  await expect(mgr.getByText("Alamat: No 9 Jalan Betul")).toBeVisible();
  await ctx.close();
  const after = await db.customer.findUniqueOrThrow({ where: { id: c.id } });
  expect([after.address, after.email]).toEqual(["No 9 Jalan Betul", "ali.crm@example.com"]);
  expect(await db.auditLog.count({ where: { action: "customer.edit", targetId: c.id } })).toBe(1);
});
