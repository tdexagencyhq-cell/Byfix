import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { E2E_DATABASE_URL, E2E_STAFF_PASSWORD, E2E_VAULT_KEY } from "./env";
import { sealSecret } from "../../src/domain/password-vault";

test.describe.configure({ mode: "serial" });

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
let main = "";
let fresh = "";
let waiting = "";
let mainToken = "";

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

async function makeTicket(n: number, tech: string, over: Record<string, unknown> = {}) {
  const customer = await db.customer.create({ data: { phone: `6019900${String(n).padStart(4, "0")}`, name: `Pelanggan ${n}`, source: "TT" } });
  const t = await db.ticket.create({
    data: {
      number: `R-2612-90${n}`,
      statusToken: `tok-ticketflow-${n}`,
      customerId: customer.id,
      brand: "Apple",
      model: "iPhone 11",
      problems: ["Skrin pecah"],
      needsPassword: true,
      secretSealed: sealSecret({ kind: "PIN", value: "4321" }, Buffer.from(E2E_VAULT_KEY, "base64")),
      agreedSen: 25000,
      warrantyMonths: 3,
      assignedTechId: tech,
      counterStaffId: tech,
      etaDone: new Date(Date.now() + 3 * 86400_000),
      checklist: { Skrin: "ROSAK" },
      termsAcceptedAt: new Date(),
      signatureKey: "sig/x.png",
      ...over,
    },
  });
  await db.ticketPhoto.createMany({ data: [1, 2, 3].map((i) => ({ ticketId: t.id, phase: "BEFORE" as const, storageKey: `before/e2e/${n}-${i}.jpg` })) });
  return t;
}

test.beforeAll(async () => {
  // Idempotent: if a failed serial run restarts the worker, beforeAll runs again and the unique phones must not collide.
  await db.$executeRawUnsafe('TRUNCATE TABLE "Ticket" CASCADE');
  await db.customer.deleteMany({ where: { phone: { in: [1, 2, 3, 4].map((n) => `6019900${String(n).padStart(4, "0")}`) } } });
  const tech = await db.staff.findUniqueOrThrow({ where: { username: "teknik1" } });
  const t1 = await makeTicket(1, tech.id);
  await makeTicket(2, tech.id, { etaDone: new Date(Date.now() - 86400_000) });
  const t3 = await makeTicket(3, tech.id);
  main = t1.id;
  fresh = t3.id;
  waiting = (await makeTicket(4, tech.id, { status: "MENUNGGU_KELULUSAN" })).id;
});
test.afterAll(() => db.$disconnect());

test("dialog: Escape, fokus masuk, Tab terkurung, fokus kembali", async ({ page }) => {
  await page.goto("/dev/komponen");
  const open = page.getByRole("button", { name: "Buka laci" });
  await open.click();
  const dlg = page.getByRole("dialog", { name: "Laci ujian" });
  await expect(dlg).toBeVisible();
  await expect(page.getByRole("button", { name: "Satu" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Dua" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Satu" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Dua" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await expect(open).toBeFocused();

  const mOpen = page.getByRole("button", { name: "Buka modal" });
  await mOpen.click();
  await expect(page.getByRole("button", { name: "Ok" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(mOpen).toBeFocused();
});

test("papan: drawer, nota, tapis Lewat", async ({ page }) => {
  await login(page, "teknik1", E2E_STAFF_PASSWORD);
  await page.goto("/papan");
  await page.getByRole("button", { name: "Buka tiket R-2612-901" }).click();
  const drawer = page.getByRole("dialog", { name: "Butiran tiket" });
  await expect(drawer).toBeVisible();
  await expect(page).toHaveURL(/\/papan$/);
  await expect(drawer.getByRole("link", { name: "WhatsApp" })).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Panggil" })).toHaveAttribute("href", /^tel:/);
  await drawer.getByRole("button", { name: "Nota", exact: true }).click();
  await drawer.getByLabel("Nota dalaman").fill("Tunggu customer bawa charger");
  await drawer.getByRole("button", { name: "Simpan nota" }).click();
  await expect(drawer.getByText("Tunggu customer bawa charger")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);

  await page.getByRole("button", { name: "Lewat", exact: true }).click();
  await expect(page.getByRole("button", { name: "Buka tiket R-2612-902" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Buka tiket R-2612-901" })).toHaveCount(0);
  await page.getByRole("button", { name: "Tiket saya" }).click();
  await expect(page.getByRole("button", { name: "Buka tiket R-2612-901" })).toBeVisible();
});

test("aliran tiket: sebut harga, kelulusan pelanggan, QC, bayaran, selesai", async ({ page, browser }) => {
  await login(page, "teknik1", E2E_STAFF_PASSWORD);
  await page.goto(`/tiket/${main}`);
  await page.getByRole("button", { name: "Diagnosis" }).click();
  await expect(page.getByText("Diagnosis", { exact: true }).first()).toBeVisible();

  // password reveal: logged
  await page.getByRole("button", { name: "Lihat password" }).click();
  await expect(page.getByText("PIN: 4321")).toBeVisible();
  expect(await db.passwordAccess.count({ where: { ticketId: main } })).toBe(1);

  // quote RM80 -> Menunggu kelulusan
  await page.getByRole("button", { name: "Bateri kembung" }).click();
  await page.getByLabel("Harga 1 (RM)").fill("80");
  await page.getByRole("button", { name: "Hantar sebut harga" }).click();
  await expect(page.getByText("Sebut harga dihantar")).toBeVisible();
  const quote = await db.quote.findFirstOrThrow({ where: { ticketId: main } });
  mainToken = quote.token;
  await page.reload();
  await expect(page.getByText("Menunggu kelulusan").first()).toBeVisible();
  // Staff never get a customer approval link (they record phone decisions with a note instead).
  await expect(page.locator('a[href^="/q/"]')).toHaveCount(0);

  // customer opens the signed link in a fresh context
  const ctx = await browser.newContext();
  const cust = await ctx.newPage();
  await cust.goto(`/q/${mainToken}`);
  await expect(cust.getByText("Nombor anda")).toBeVisible();
  await expect(cust.getByText("Harga asal RM 250.00")).toBeVisible();
  await expect(cust.getByText("RM 330.00")).toBeVisible();
  await cust.getByLabel("Nombor anda").fill("012-345 6789");
  await cust.getByRole("button", { name: "Nak bercakap dengan technician" }).click();
  await expect(cust.getByText("Technician akan menghubungi anda")).toBeVisible();
  // A typed number must be the ticket's own number (final review minor c).
  await cust.getByRole("button", { name: /^SETUJU/ }).click();
  await expect(cust.getByText("Nombor tidak sepadan dengan tiket ini")).toBeVisible();
  await cust.getByLabel("Nombor anda").fill("019-900 0001");
  await cust.getByRole("button", { name: /^SETUJU/ }).click();
  await expect(cust.getByText("Anda telah bersetuju")).toBeVisible();
  await cust.reload();
  await expect(cust.getByText(/Keputusan telah dibuat oleh 019-\*\*\* 0001/)).toBeVisible();
  await ctx.close();
  expect((await db.ticket.findUniqueOrThrow({ where: { id: main } })).status).toBe("SEDANG_BAIKI");

  // forged ?n= is ignored: the page asks for the number again
  const ctx2 = await browser.newContext();
  const forged = await ctx2.newPage();
  await forged.goto(`/q/${(await db.quote.create({ data: { ticketId: waiting, token: "forge-test-token-aaaaaaaa", items: [], extraSen: 100 } })).token}?n=60111111111.badsig`);
  await expect(forged.getByLabel("Nombor anda")).toBeVisible();
  await ctx2.close();

  // QC -> Siap diambil blocked until 3 AFTER photos
  await page.goto(`/tiket/${main}`);
  await page.getByRole("button", { name: "QC", exact: true }).click();
  // post-repair checklist first (not overridable), then the AFTER photo guard
  await expect(page.getByText("Lengkapkan semakan selepas repair")).toBeVisible();
  await expect(page.getByRole("button", { name: "Override" })).toHaveCount(0);
  await page.getByRole("button", { name: "Semua OK" }).click();
  await page.getByRole("button", { name: "Simpan semakan" }).click();
  await expect(page.getByText("Semakan selepas repair disimpan")).toBeVisible();
  await expect(page.getByText("Ambil 3 gambar SELEPAS dahulu")).toBeVisible();
  await expect(page.getByRole("button", { name: "Siap diambil" })).toBeDisabled();
  const input = page.getByTestId("photo-input");
  for (let i = 0; i < 3; i++) {
    await input.setInputFiles({ name: `a${i}.png`, mimeType: "image/png", buffer: PNG });
    await expect(page.getByText(`${i + 1}/3 gambar`)).toBeVisible();
  }
  await page.getByRole("button", { name: "Simpan gambar SELEPAS" }).click();
  await expect(page.getByText("SELEPAS (3/3)")).toBeVisible();
  await page.getByRole("button", { name: "Siap diambil" }).click();

  // payment RM330 -> Selesai
  await expect(page.getByRole("heading", { name: "Rekod bayaran" })).toBeVisible();
  await page.getByLabel("Jumlah dibayar (RM)").fill("1");
  await page.getByRole("button", { name: "Rekod bayaran" }).click();
  await expect(page.getByText("Jumlah bayaran mesti sama dengan baki RM 330.00")).toBeVisible();
  await page.getByLabel("Jumlah dibayar (RM)").fill("330");
  await page.getByRole("button", { name: "Rekod bayaran" }).click();
  await expect(page.getByText("Bayaran direkod")).toBeVisible();
  // Recording the payment closes the ticket: no separate "Selesai" step.
  await expect(page.getByText("Tiada perubahan status lagi")).toBeVisible();
  await expect(page.getByRole("button", { name: "Lihat password" })).toHaveCount(0);
  const t = await db.ticket.findUniqueOrThrow({ where: { id: main } });
  expect(t.status).toBe("SELESAI");
  expect(t.secretSealed).toBeNull();
  expect(t.warrantyEndsAt).not.toBeNull();
});

test("sebut harga tertunggak: staf rekod keputusan; pautan lama tidak aktif; kaunter tiada password", async ({ page, browser }) => {
  await login(page, "teknik1", E2E_STAFF_PASSWORD);
  await page.goto(`/tiket/${fresh}`);
  await page.getByRole("button", { name: "Diagnosis" }).click();
  await expect(page.getByRole("button", { name: "Lihat password" })).toBeVisible();
  await page.getByRole("button", { name: "Kamera rosak" }).click();
  await page.getByLabel("Harga 1 (RM)").fill("50");
  await page.getByRole("button", { name: "Hantar sebut harga" }).click();
  await expect(page.getByText("Sebut harga dihantar")).toBeVisible();
  const q = await db.quote.findFirstOrThrow({ where: { ticketId: fresh, token: { not: "forge-test-token-aaaaaaaa" } } });
  await page.reload();
  await page.getByLabel(/^Nota \(wajib\)/).fill("pelanggan tarik balik melalui panggilan");
  await page.getByRole("button", { name: "Tarik balik sebut harga" }).click();
  await expect(page.getByText("Ditarik balik oleh staf", { exact: true })).toBeVisible();

  const ctx = await browser.newContext();
  const cust = await ctx.newPage();
  await cust.goto(`/q/${q.token}`);
  await expect(cust.getByText("Sebut harga ini tidak lagi aktif")).toBeVisible();
  await ctx.close();

  // counter may open the ticket but never sees the password
  const cctx = await browser.newContext();
  const counter = await cctx.newPage();
  await login(counter, "kaunter1", E2E_STAFF_PASSWORD);
  await counter.goto(`/tiket/${fresh}`);
  await expect(counter.getByRole("heading", { name: "R-2612-903" })).toBeVisible();
  await expect(counter.getByRole("button", { name: "Lihat password" })).toHaveCount(0);
  await cctx.close();
});
