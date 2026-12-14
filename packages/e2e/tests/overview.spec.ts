import type { Page } from "@playwright/test";

import { expect, test, token, H } from "./fixtures.ts";

const stat = (page: Page, label: string) =>
  page.locator(".stat", { has: page.getByText(label, { exact: true }) });

test.describe("overview", () => {
  test("sums up this year and links to the households", async ({ page }) => {
    await page.goto("/admin/overview");
    await expect(
      stat(page, `On the ${new Date().getFullYear()} list`)
    ).toContainText("8");
    await expect(stat(page, "Labels ready")).toContainText("7");
    await expect(stat(page, "Confirmed")).toContainText("1");
    await expect(stat(page, "Waiting on a reply")).toContainText("1");
    await expect(stat(page, "No email on file")).toContainText("1");

    await stat(page, "No email on file").click();
    await expect(page).toHaveURL(/filter=no-email/);
  });

  test("shows what households changed from their link", async ({ page }) => {
    await page.goto(`/confirm/${token(H.testers.id)}?details`);
    await page.getByLabel("Phone").fill("302-555-0199");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("We've updated your details")).toBeVisible();

    await page.goto("/admin/overview");
    const row = page.getByRole("row", { name: new RegExp(H.testers.name) });
    await expect(row).toContainText("phone");
  });
});
