import { expect, request, test } from "@playwright/test";

/**
 * Checks on the deployed app that the local suite can't make: it's up with
 * its bindings and secrets, and Cloudflare Access guards the admin.
 *
 * Tests tagged @public need no Access login, so they also run against
 * production after each deploy (`--grep @public`).
 */

test("the home page loads", { tag: "@public" }, async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Christmas Cards" })
  ).toBeVisible();
});

test(
  "an unknown confirm link is a 404",
  { tag: "@public" },
  async ({ request }) => {
    const res = await request.get("/confirm/not-a-real-token");
    expect(res.status()).toBe(404);
  }
);

test(
  "the admin sends strangers to the Access login",
  { tag: "@public" },
  async ({ baseURL }) => {
    // A client without the CI service token. New request contexts inherit
    // the config's headers, so clear them explicitly.
    const stranger = await request.newContext({
      baseURL,
      extraHTTPHeaders: {}
    });
    const res = await stranger.get("/admin", { maxRedirects: 0 });
    expect([302, 303]).toContain(res.status());
    expect(res.headers().location).toContain(".cloudflareaccess.com");
    await stranger.dispose();
  }
);

test("the admin opens with the CI service token", async ({ page }) => {
  test.skip(
    !process.env.CLOUDFLARE_ACCESS_CLIENT_ID,
    "needs CLOUDFLARE_ACCESS_CLIENT_ID and CLOUDFLARE_ACCESS_CLIENT_SECRET"
  );
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(200);
  await expect(page).toHaveURL(/\/admin/);
  await expect(page.locator('a[href="/admin/send"]')).toBeVisible();
});
