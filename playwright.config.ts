import { defineConfig } from "@playwright/test";
import { E2E_DATABASE_URL, E2E_SESSION_SECRET, E2E_VAULT_KEY, E2E_TV_TOKEN } from "./tests/e2e/env";

const PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  // The dev server compiles each route on first hit, and the long flow specs make 20+ requests in one test:
  // ticket-flow's main test takes ~16s cold on an idle machine, so the 30s default left under 2x headroom.
  timeout: 90_000,
  expect: { timeout: 10_000 },
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Set PW_CHROMIUM_PATH to use a pre-installed Chromium instead of Playwright's download.
    launchOptions: process.env.PW_CHROMIUM_PATH
      ? { executablePath: process.env.PW_CHROMIUM_PATH }
      : {},
  },
  webServer: {
    command: `npm run dev -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    // Always start our own server so it is guaranteed to use the byfix_e2e database.
    reuseExistingServer: false,
    // E=1 enables the test-only OTP reader route (never in production).
    env: { DATABASE_URL: E2E_DATABASE_URL, SESSION_SECRET: E2E_SESSION_SECRET, VAULT_KEY: E2E_VAULT_KEY, E2E: "1", TV_TOKEN: E2E_TV_TOKEN, GOOGLE_REVIEW_URL: "https://g.page/r/e2e-full-flow/review" },
    timeout: 120_000,
  },
});
