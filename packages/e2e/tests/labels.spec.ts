import { expect, H, test } from "./fixtures.ts";

test.describe("label sheets", () => {
  test("lays this year's list out on Avery 8163 sheets", async ({ page }) => {
    await page.goto("/admin/labels");
    await expect(
      page.getByRole("heading", { name: /Print labels/ })
    ).toContainText("7");
    const sheet = page.getByRole("region", { name: "Sheet 1" });
    const labels = sheet.locator(".label:not(.empty-label)");
    await expect(labels).toHaveCount(7);
    // Sorted by card name, name first, the Home address for two homes.
    await expect(labels.first()).toContainText(H.updater.name);
    await expect(
      sheet.locator(".label", { hasText: H.twoHomes.name })
    ).toContainText("10 HOME ST");
    await expect(page.getByText("Do Not Send Family")).toHaveCount(0);
  });

  test("can start part way down a used sheet", async ({ page }) => {
    await page.goto("/admin/labels");
    await page.getByRole("link", { name: "Start at label 6" }).click();
    await expect(page).toHaveURL(/start=6/);
    const first = page.getByRole("region", { name: "Sheet 1" });
    await expect(first.locator(".empty-label")).toHaveCount(5);
    await expect(first.locator(".label:not(.empty-label)")).toHaveCount(5);
    await expect(
      page
        .getByRole("region", { name: "Sheet 2" })
        .locator(".label:not(.empty-label)")
    ).toHaveCount(2);
  });
});
