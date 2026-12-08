import { test, expect } from "@playwright/test";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("photo capture: gagal kali kedua, cuba lagi berjaya", async ({ page }) => {
  await page.goto("/dev/komponen");
  const input = page.getByTestId("photo-input");
  await expect(page.getByText("0/3 gambar")).toBeVisible();
  for (let i = 1; i <= 3; i++) {
    await input.setInputFiles({ name: `f${i}.png`, mimeType: "image/png", buffer: PNG });
    if (i === 1) await expect(page.getByText("1/3 gambar")).toBeVisible();
  }
  await expect(page.getByText("2/3 gambar")).toBeVisible();
  const retry = page.getByRole("button", { name: /Cuba lagi/ });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.getByText("3/3 gambar")).toBeVisible();
  await expect(page.getByTestId("keys")).toContainText("foto-3");
});

test("pattern pad: minimum 4 titik dan output corak", async ({ page }) => {
  await page.goto("/dev/komponen");
  const grid = page.getByTestId("pattern-grid");
  const box = (await grid.boundingBox())!;
  const dot = (i: number) => ({ x: box.x + (i % 3) * 80 + 40, y: box.y + Math.floor(i / 3) * 80 + 40 });
  async function drag(idx: number[]) {
    await page.mouse.move(dot(idx[0]).x, dot(idx[0]).y);
    await page.mouse.down();
    for (const i of idx.slice(1)) await page.mouse.move(dot(i).x, dot(i).y, { steps: 4 });
    await page.mouse.up();
  }
  await drag([0, 1, 2]);
  await expect(page.getByText("Corak mesti sekurang-kurangnya 4 titik")).toBeVisible();
  await drag([0, 1, 2, 5]);
  await expect(page.getByText("Corak mesti sekurang-kurangnya 4 titik")).toHaveCount(0);
  await expect(page.getByTestId("secret")).toHaveText('{"kind":"PATTERN","points":[0,1,2,5]}');
  await page.getByRole("tab", { name: "PIN" }).click();
  await page.getByLabel("PIN peranti").fill("1234");
  await expect(page.getByTestId("secret")).toHaveText('{"kind":"PIN","value":"1234"}');
});

test("signature pad: lukis dan padam", async ({ page }) => {
  await page.goto("/dev/komponen");
  const c = page.getByTestId("signature-canvas");
  await c.scrollIntoViewIfNeeded();
  const b = (await c.boundingBox())!;
  await page.mouse.move(b.x + 20, b.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + 100, b.y + 80, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId("sig")).toHaveText("ada");
  await page.getByRole("button", { name: "Padam", exact: true }).click();
  await expect(page.getByTestId("sig")).toHaveText("kosong");
});

test("imei: manual sah dan tidak sah", async ({ page }) => {
  await page.goto("/dev/komponen");
  const f = page.getByLabel("IMEI (15 digit)");
  await f.fill("490154203237519");
  await expect(page.getByText("IMEI tidak sah")).toBeVisible();
  await f.fill("490154203237518");
  await expect(page.getByText("IMEI tidak sah")).toHaveCount(0);
  await expect(page.getByTestId("imei")).toHaveText("490154203237518");
});

test("photo capture: fail bukan gambar ditolak dan tidak menghalang", async ({ page }) => {
  await page.goto("/dev/komponen");
  const input = page.getByTestId("photo-input");
  for (let i = 0; i < 4; i++) {
    await input.setInputFiles({ name: "x.heic", mimeType: "text/plain", buffer: Buffer.from("bukan gambar") });
  }
  await expect(page.getByText("Format gambar tidak disokong, sila ambil semula")).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Ambil gambar" })).toBeEnabled();
  await page.getByRole("button", { name: "Buang" }).first().click();
  await expect(page.getByText("Format gambar tidak disokong, sila ambil semula")).toHaveCount(3);
  await expect(page.getByText("0/3 gambar")).toBeVisible();
});

test("photo capture: Buang pada baris gagal dan butang dimatikan bila cukup", async ({ page }) => {
  await page.goto("/dev/komponen");
  const input = page.getByTestId("photo-input");
  for (let i = 1; i <= 3; i++) await input.setInputFiles({ name: `f${i}.png`, mimeType: "image/png", buffer: PNG });
  await expect(page.getByRole("button", { name: /Cuba lagi/ })).toBeVisible(); // 2nd upload failed
  await page.getByRole("button", { name: "Buang" }).click();
  await expect(page.getByRole("button", { name: /Cuba lagi/ })).toHaveCount(0);
  await expect(page.getByText("2/3 gambar")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ambil gambar" })).toBeEnabled();
  await input.setInputFiles({ name: "f4.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("3/3 gambar")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ambil gambar" })).toBeDisabled();
});
