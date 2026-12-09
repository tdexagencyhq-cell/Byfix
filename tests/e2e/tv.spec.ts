import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { E2E_DATABASE_URL, E2E_STAFF_PASSWORD, E2E_TV_TOKEN } from "./env";

test.describe.configure({ mode: "serial" });
const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
const day = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

test.beforeAll(async () => {
  await db.queueEntry.deleteMany({ where: { day } });
  await db.queueCounter.deleteMany({ where: { day } });
  await db.queueCounter.create({ data: { day, last: 3 } });
  await db.queueEntry.createMany({
    data: [1, 2, 3].map((seq) => ({ day, seq, number: `A00${seq}` })),
  });
});
test.afterAll(() => db.$disconnect());

test("/tv without a valid token is 404", async ({ request }) => {
  expect((await request.get("/tv")).status()).toBe(404);
  expect((await request.get("/tv?k=salah")).status()).toBe(404);
  expect((await request.get("/api/tv/state?k=salah")).status()).toBe(404);
  const ok = await request.get(`/tv?k=${E2E_TV_TOKEN}`);
  expect(ok.status()).toBe(200);
  expect(ok.headers()["referrer-policy"]).toBe("no-referrer");
  expect(ok.headers()["x-robots-tag"]).toContain("noindex");
});

test("counter calls twice and the TV shows A002", async ({ page, browser }) => {
  await page.goto("/login");
  await page.getByLabel("Nama pengguna").fill("kaunter1");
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

  const tv = await (await browser.newContext()).newPage();
  await tv.goto(`/tv?k=${E2E_TV_TOKEN}`);
  await expect(tv.getByText("Ketik untuk aktifkan bunyi")).toBeVisible();
  await tv.getByText("Ketik untuk aktifkan bunyi").click();
  await expect(tv.getByTestId("tv-serving")).toHaveText("—");

  await page.goto("/kaunter/giliran");
  await page.getByRole("button", { name: "Panggil seterusnya" }).click();
  await expect(page.getByRole("status")).toHaveText("Memanggil A001");
  await page.getByRole("button", { name: "Panggil seterusnya" }).click();
  await expect(page.getByRole("status")).toHaveText("Memanggil A002");

  await expect(tv.getByTestId("tv-serving")).toHaveText("A002", { timeout: 15_000 });
  await expect(tv.getByTestId("tv-next")).toHaveText("A003");
});
