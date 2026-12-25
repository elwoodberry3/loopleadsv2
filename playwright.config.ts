import { defineConfig, devices } from "@playwright/test";
import { e2eServerEnv } from "./tests/e2e/support/env";

const PORT = Number(process.env.E2E_PORT ?? 3100);

// e2e runs `next dev` (the report preview exists only in development) with its own build
// folder and database; see tests/e2e/support/env.ts. Needs TEST_DATABASE_ADMIN_URL.
export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // A saved "accept" choice, so the cookie banner does not cover the pages under test and
    // campaign attribution is recorded as before.
    // tests/e2e/public-theme.spec.ts starts without it to test the banner itself.
    storageState: "tests/e2e/support/consent-state.json",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm exec next dev --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    // PORT: the PDF job calls this same server to print the report page.
    env: { ...e2eServerEnv(), PORT: String(PORT) },
    // Always our own server: a reused one would lack the e2e environment.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
