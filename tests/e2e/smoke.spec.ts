import { test, expect } from "@playwright/test";

test("halaman utama guna tema gelap Byfix", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("BYFIX").first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "ms");

  const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bodyBg).toBe("rgb(10, 10, 10)");

  const button = page.locator("main button").first();
  await expect(button).toBeVisible();
  const btnBg = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(btnBg).toBe("rgb(227, 6, 19)");
});
