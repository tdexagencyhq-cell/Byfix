import { test, expect } from "@playwright/test";

test("halaman log masuk guna tema gelap Byfix; / tanpa sesi ke /login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText("BYFIX")).toHaveCount(1);
  await expect(page.locator("html")).toHaveAttribute("lang", "ms");

  const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bodyBg).toBe("rgb(10, 10, 10)");

  const button = page.locator("main button").first();
  await expect(button).toBeVisible();
  const btnBg = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(btnBg).toBe("rgb(227, 6, 19)");
});
