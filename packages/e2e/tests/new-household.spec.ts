import { eq, households } from "@christmas-cards/db";
import type { Page } from "@playwright/test";

import { expect, H, pane, test, year } from "./fixtures.ts";

const fixtureCount = Object.keys(H).length;

/** Open the new-household form from the button beside the search box. */
async function openForm(page: Page) {
  await page.goto("/admin");
  await page.getByRole("link", { name: "Add household" }).click();
  await expect(page).toHaveURL(/\/admin\/households\/new$/);
  await expect(
    pane(page).getByRole("heading", { name: "New household" })
  ).toBeVisible();
}

async function fillAddress(
  page: Page,
  a: { line1: string; city?: string; state?: string; zip?: string }
) {
  const p = pane(page);
  await p.getByLabel("Street address").fill(a.line1);
  await p.getByLabel("City").fill(a.city ?? "");
  await p.getByLabel("State", { exact: true }).fill(a.state ?? "");
  await p.getByLabel("ZIP").fill(a.zip ?? "");
}

const submit = (page: Page) =>
  pane(page).getByRole("button", { name: "Add household" }).click();

test.describe("adding a household", () => {
  test("adds a household with a verified address", async ({ page, db }) => {
    await openForm(page);
    const p = pane(page);
    await p.getByLabel("Card name").fill("The Newcomers");
    await p.getByLabel("First name", { exact: true }).fill("Nia");
    await p.getByLabel("Last name", { exact: true }).fill("Newcomer");
    await p.getByLabel("Email").fill("nia@example.test");
    await p.getByLabel("Contact of").fill("Heather");
    await fillAddress(page, {
      line1: "12 Fresh St",
      city: "Dover",
      state: "de",
      zip: "19901"
    });
    await submit(page);

    // Lands on the new household's page.
    await expect(page).toHaveURL(/\/admin\/households\/[\w-]{36}$/);
    await expect(
      p.getByRole("heading", { name: "The Newcomers", exact: true })
    ).toBeVisible();
    await expect(p.getByText("12 FRESH ST")).toBeVisible();
    await expect(p.getByText("DOVER, DE 19901-0001")).toBeVisible();
    await expect(p.getByText("Sending", { exact: true })).toBeVisible();

    // It's in the list beside the pane...
    await expect(
      page.locator(".list").getByRole("link", { name: /The Newcomers/ })
    ).toBeVisible();
    // ...and on this year's card list once the pane is closed.
    await p.getByRole("link", { name: "Close" }).click();
    await expect(
      page.getByRole("checkbox", {
        name: `Send The Newcomers a card in ${year}`
      })
    ).toBeChecked();

    const saved = await db.query.households.findFirst({
      where: eq(households.cardName, "The Newcomers"),
      with: { addresses: true }
    });
    expect(saved).toMatchObject({
      firstName: "Nia",
      lastName: "Newcomer",
      email: "nia@example.test",
      contactOf: "Heather",
      status: "Active",
      firstName2: null
    });
    expect(saved!.confirmToken).toMatch(/^[\w-]{32}$/);
    expect(saved!.addresses).toMatchObject([
      {
        line1: "12 FRESH ST",
        homeType: "Home",
        source: "Admin",
        isCurrent: true,
        verification: "Match-Mailable"
      }
    ]);
  });

  test("adds a household without an address", async ({ page, db }) => {
    await openForm(page);
    const p = pane(page);
    await p.getByLabel("Card name").fill("Address Unknown");
    await p.getByLabel("Status").selectOption("NeedsAddress");
    await submit(page);

    await expect(
      p.getByRole("heading", { name: "Address Unknown", exact: true })
    ).toBeVisible();
    await expect(p.getByText("No current address.")).toBeVisible();
    const saved = await db.query.households.findFirst({
      where: eq(households.cardName, "Address Unknown"),
      with: { addresses: true }
    });
    expect(saved).toMatchObject({ status: "NeedsAddress", addresses: [] });
  });

  test("a half-filled address is sent back to finish", async ({ page, db }) => {
    await openForm(page);
    const p = pane(page);
    await p.getByLabel("Card name").fill("Half An Address");
    // The fields aren't required in the browser when the address is optional.
    await p.getByLabel("Street address").fill("12 Fresh St");
    await submit(page);

    await expect(
      p.getByText("Street, city, state and ZIP are required.")
    ).toBeVisible();
    // What was typed stays in the form.
    await expect(p.getByLabel("Card name")).toHaveValue("Half An Address");
    expect(await db.$count(households)).toBe(fixtureCount);
  });

  test("an address USPS can't find is saved only when forced", async ({
    page,
    db
  }) => {
    await openForm(page);
    const p = pane(page);
    await p.getByLabel("Card name").fill("The Lost Ones");
    await fillAddress(page, {
      line1: "1 Nowhere Rd",
      city: "Dover",
      state: "DE",
      zip: "19901"
    });
    await submit(page);
    await expect(p.getByText(/couldn't find that address/)).toBeVisible();
    expect(await db.$count(households)).toBe(fixtureCount);

    await p.getByLabel(/Save anyway/).check();
    await submit(page);
    await expect(
      p.getByRole("heading", { name: "The Lost Ones", exact: true })
    ).toBeVisible();
    await expect(
      p.getByText("USPS can't find this address").first()
    ).toBeVisible();
  });

  test("keeps the list's filter and closes back to it", async ({ page }) => {
    await page.goto("/admin?filter=no-email");
    await page.getByRole("link", { name: "Add household" }).click();
    await expect(page).toHaveURL(/\/admin\/households\/new\?filter=no-email$/);

    await pane(page).getByRole("link", { name: "Close" }).click();
    await expect(page).toHaveURL(/\/admin\?filter=no-email$/);
    await expect(pane(page)).toHaveCount(0);
  });
});
