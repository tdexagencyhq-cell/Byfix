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
