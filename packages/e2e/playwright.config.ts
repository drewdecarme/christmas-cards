import { defineConfig, devices } from "@playwright/test";

/**
 * The local suite (tests/): Playwright starts the app in its `e2e`
 * environment (own database, simulated email) on port 5199, plus a stand-in
 * Smarty server (fake-smarty.ts) on port 5198.
 * Tests against a deployed app use playwright.preview.config.ts.
 */
const baseURL = "http://localhost:5199";
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./tests",
  // Every test resets one shared database, so tests run one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure"
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // Stand-in for the Smarty API; the e2e env's SMARTY_URL points here.
      command: "node fake-smarty.ts",
      url: "http://localhost:5198/health",
      reuseExistingServer: !ci
    },
    {
      command:
        "yarn workspace @christmas-cards/web db:migrate:e2e && yarn workspace @christmas-cards/web dev:e2e",
      cwd: "../..",
      url: baseURL,
      reuseExistingServer: !ci,
      timeout: 120_000
    }
  ]
});
