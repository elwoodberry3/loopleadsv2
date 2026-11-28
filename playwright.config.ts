import { defineConfig, devices } from "@playwright/test";

// E2E_PORT lets a local run reuse an already-running `pnpm dev` (Next 16 allows only one
// dev server per project folder). CI always starts its own server on 3100.
const PORT = Number(process.env.E2E_PORT ?? 3100);

// The report preview exists only in development (it returns 404 in production),
// so e2e runs against `next dev`.
export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm exec next dev --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
