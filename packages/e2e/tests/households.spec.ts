import type { Page } from "@playwright/test";

import { decide, expect, H, test, year } from "./fixtures.ts";

/** Run a click and wait for the checkbox's background save to finish. */
async function saved(page: Page, click: () => Promise<void>) {
  const response = page.waitForResponse(
    (r) =>
      r.url().includes("/admin/send-decisions") &&
      r.request().method() === "POST"
  );
  await click();
  expect((await response).ok()).toBeTruthy();
}

const chip = (label: string) =>
  ({
    name: new RegExp(`^${label.replace("{year}", String(year))} \\d+$`)
  }) as const;

test.describe("households table", () => {
  test("lists every household with filter counts", async ({ page }) => {
    await page.goto("/admin");
    await expect(
      page.getByRole("heading", { name: /Households/ })
    ).toBeVisible();
    for (const h of Object.values(H)) {
      await expect(
        page.getByRole("link", { name: new RegExp(h.name) })
      ).toBeVisible();
    }

    const counts: [string, number][] = [
      ["All", 10],
      ["On {year} list", 8],
      ["Skipped {year}", 0],
      ["Not reviewed {year}", 8],
      ["Not confirmed this year", 6],
      ["USPS flags", 1],
      ["Missing email", 1],
      ["Needs address", 1],
      ["Missing last name", 1]
    ];
    for (const [label, n] of counts) {
      await expect(page.getByRole("link", chip(label))).toHaveText(
        new RegExp(` ${n}$`)
      );
    }
  });

  test("filters narrow the list", async ({ page }) => {
    await page.goto("/admin");
    await page.getByRole("link", chip("USPS flags")).click();
    await expect(page).toHaveURL(/filter=flagged/);
    await expect(page.getByRole("row")).toHaveCount(2); // header + The Vacants
    await expect(page.getByText("USPS says vacant")).toBeVisible();

    await page.getByRole("link", chip("Missing email")).click();
    await expect(
      page.getByRole("link", { name: new RegExp(H.noEmail.name) })
    ).toBeVisible();
    await expect(page.getByRole("row")).toHaveCount(2);
  });

  test("search matches names", async ({ page }) => {
    await page.goto("/admin");
    await page.getByPlaceholder("Search name, address, email").fill("updater");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/q=updater/);
    await expect(page.getByRole("row")).toHaveCount(2);
    await expect(
      page.getByRole("link", { name: new RegExp(H.updater.name) })
    ).toBeVisible();
  });

  test("unticking a household skips it this year and saves", async ({
    page
  }) => {
    await page.goto("/admin");
    const box = page.getByRole("checkbox", {
      name: `Send ${H.testers.name} a card in ${year}`
    });
    await expect(box).toBeChecked();
    await saved(page, () => box.uncheck());
    await expect(box).not.toBeChecked();

    await page.reload();
    await expect(box).not.toBeChecked();
    await expect(page.getByRole("link", chip("Skipped {year}"))).toHaveText(
      / 1$/
    );
    await expect(page.getByRole("link", chip("On {year} list"))).toHaveText(
      / 7$/
    );

    await saved(page, () => box.check());
    await page.reload();
    await expect(box).toBeChecked();
    await expect(page.getByRole("link", chip("Skipped {year}"))).toHaveText(
      / 0$/
    );
    // Re-ticking is a decision too, so they're no longer "not reviewed".
    await expect(
      page.getByRole("link", chip("Not reviewed {year}"))
    ).toHaveText(/ 7$/);
  });

  test("the header box ticks only the rows shown", async ({ page }) => {
    await page.goto("/admin?q=family");
    // Shown: No Email, Needs Address, Do Not Send, Moved Away, Two Homes.
    await expect(page.getByRole("row")).toHaveCount(6);
    const all = page.getByRole("checkbox", {
      name: `Send ${year} cards to every household shown`
    });
    await expect(all).toBeChecked();
    await saved(page, () => all.uncheck());
    await expect(all).not.toBeChecked();

    await page.goto("/admin?filter=skipped");
    for (const h of [H.noEmail, H.needsAddress, H.twoHomes]) {
      await expect(
        page.getByRole("link", { name: new RegExp(h.name) })
      ).toBeVisible();
    }
    // Locked households are never written, so only the 3 open ones are skipped.
    await expect(page.getByRole("row")).toHaveCount(4);
  });

  test("Do not send and Moved households are locked off", async ({ page }) => {
    await page.goto("/admin");
    for (const h of [H.doNotSend, H.moved]) {
      const box = page.getByRole("checkbox", {
        name: `Send ${h.name} a card in ${year}`
      });
      await expect(box).toBeDisabled();
      await expect(box).not.toBeChecked();
    }
  });

  test("a skip made elsewhere shows in the table", async ({ page, db }) => {
    await decide(db, [H.vacant.id], "Skip");
    await page.goto("/admin");
    await expect(
      page.getByRole("checkbox", {
        name: `Send ${H.vacant.name} a card in ${year}`
      })
    ).not.toBeChecked();
  });

  test("opening a household shows it beside the list", async ({ page }) => {
    await page.goto("/admin");
    await page.getByRole("link", { name: new RegExp(H.testers.name) }).click();
    await expect(page).toHaveURL(
      new RegExp(`/admin/households/${H.testers.id}`)
    );
    await expect(
      page.getByRole("heading", { level: 1, name: H.testers.name })
    ).toBeVisible();

    await page.getByRole("link", { name: "Close" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(
      page.getByRole("heading", { level: 1, name: H.testers.name })
    ).toBeHidden();
  });
});
