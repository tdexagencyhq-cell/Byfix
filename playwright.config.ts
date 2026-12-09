import { defineConfig } from "@playwright/test";
import { E2E_DATABASE_URL, E2E_SESSION_SECRET, E2E_VAULT_KEY, E2E_TV_TOKEN } from "./tests/e2e/env";

const PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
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
    env: { DATABASE_URL: E2E_DATABASE_URL, SESSION_SECRET: E2E_SESSION_SECRET, VAULT_KEY: E2E_VAULT_KEY, E2E: "1", TV_TOKEN: E2E_TV_TOKEN },
    timeout: 120_000,
  },
});
