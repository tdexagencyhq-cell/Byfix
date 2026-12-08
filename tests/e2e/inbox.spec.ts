import { test, expect } from "@playwright/test";
import { E2E_STAFF_PASSWORD } from "./env";

test("pengurus buka inbox dan mulakan perbualan dari nombor pelanggan", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Nama pengguna").fill("pengurus1");
  await page.getByLabel("Kata laluan").fill(E2E_STAFF_PASSWORD);
  await page.getByRole("button", { name: "Log masuk" }).click();
  await page.waitForURL(/\/(ikrar|papan)/);
  await page.goto("/inbox");
  if (page.url().includes("/ikrar")) {
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Saya setuju" }).click();
    await expect(page).toHaveURL(/\/papan/);
    await page.goto("/inbox");
  }
  await expect(page.getByRole("heading", { name: "Inbox WhatsApp" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Belum diambil" })).toBeVisible();

  await page.goto("/inbox?phone=60198765432");
  await expect(page).toHaveURL(/\/inbox\/[a-z0-9]+/);
  await expect(page.getByText("Lebih 24 jam — hanya mesej templat dibenarkan")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ambil perbualan" })).toBeVisible();
});
