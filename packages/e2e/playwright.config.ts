import { defineConfig, devices } from "@playwright/test";

/**
 * Locally and in the PR job, Playwright starts the app in its `e2e`
 * environment (own database, simulated email) on port 5199, plus a stand-in
 * Smarty server (fake-smarty.ts) on port 5198.
 * Set E2E_BASE_URL to test a deployed Preview instead; then
 * CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET (an Access service token)
 * get the tests past Cloudflare Access.
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:5199";
const ci = Boolean(process.env.CI);
const accessHeaders: Record<string, string> = process.env.CF_ACCESS_CLIENT_ID
  ? {
      "CF-Access-Client-Id": process.env.CF_ACCESS_CLIENT_ID,
      "CF-Access-Client-Secret": process.env.CF_ACCESS_CLIENT_SECRET ?? ""
    }
  : {};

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
    extraHTTPHeaders: accessHeaders,
    trace: "retain-on-failure",
    screenshot: "only-on-failure"
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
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
