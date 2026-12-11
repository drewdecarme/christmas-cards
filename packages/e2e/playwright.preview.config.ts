import { defineConfig, devices } from "@playwright/test";

/**
 * Tests against a deployed app (preview/): a PR's Preview, or production
 * after a deploy (`--grep @public`). Nothing is started locally.
 *
 *   E2E_BASE_URL               the app, e.g. https://pr-12.christmas-cards.drewdecarme.com
 *   CLOUDFLARE_ACCESS_CLIENT_ID/SECRET an Access service token, to get past Cloudflare Access
 *
 * The email test also needs E2E_GMAIL_ADDRESS, E2E_GMAIL_APP_PASSWORD and
 * packages/web/.wrangler/preview-db.json (from `preview-db.ts up <pr>`).
 */
const baseURL = process.env.E2E_BASE_URL;
if (!baseURL) throw new Error("Set E2E_BASE_URL to the deployed app.");
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./preview",
  fullyParallel: false,
  workers: 1,
  forbidOnly: ci,
  // A real email can be slow; a retry would send a second one.
  retries: 0,
  reporter: ci ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    extraHTTPHeaders: process.env.CLOUDFLARE_ACCESS_CLIENT_ID
      ? {
          "CF-Access-Client-Id": process.env.CLOUDFLARE_ACCESS_CLIENT_ID,
          "CF-Access-Client-Secret":
            process.env.CLOUDFLARE_ACCESS_CLIENT_SECRET ?? ""
        }
      : {},
    trace: "retain-on-failure",
    screenshot: "only-on-failure"
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }]
});
