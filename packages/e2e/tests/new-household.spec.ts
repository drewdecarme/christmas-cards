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

const toast = (page: Page, text: string) =>
  expect(page.getByRole("status").filter({ hasText: text })).toHaveText(
    new RegExp(`${text.replace(/[.?]/g, "\\$&")}$`)
  );

/** Let the form submit what the browser would refuse, to reach the server's checks. */
const skipBrowserChecks = (page: Page) =>
  pane(page)
    .locator("form")
    .evaluate((f: HTMLFormElement) => {
      f.noValidate = true;
    });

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
    await toast(page, "Household added.");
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
    await toast(page, "Household added. Saved with USPS warnings.");
    await expect(
      p.getByText("USPS can't find this address").first()
    ).toBeVisible();
  });

  test("the added message shows once", async ({ page }) => {
    await openForm(page);
    await pane(page).getByLabel("Card name").fill("Just Once");
    await submit(page);
    await toast(page, "Household added.");

    await page.reload();
    await expect(
      pane(page).getByRole("heading", { name: "Just Once", exact: true })
    ).toBeVisible();
    await expect(page.getByRole("status")).toHaveCount(0);
  });

  test("a building with units needs a unit number", async ({ page, db }) => {
    await openForm(page);
    const p = pane(page);
    await p.getByLabel("Card name").fill("The Flatmates");
    await fillAddress(page, {
      line1: "1 Sunny Apartments",
      city: "Dover",
      state: "DE",
      zip: "19901"
    });
    await submit(page);
    await expect(p.getByText(/several units/)).toBeVisible();
    expect(await db.$count(households)).toBe(fixtureCount);

    await p.getByLabel(/Apartment, suite or unit/).fill("Apt 4B");
    await submit(page);
    await toast(page, "Household added.");
    await expect(p.getByText("1 SUNNY APARTMENTS")).toBeVisible();
    await expect(p.getByText("APT 4B")).toBeVisible();
  });

  test("a building with units can be saved anyway, flagged", async ({
    page
  }) => {
    await openForm(page);
    const p = pane(page);
    await p.getByLabel("Card name").fill("Unit Unknown");
    await fillAddress(page, {
      line1: "1 Sunny Apartments",
      city: "Dover",
      state: "DE",
      zip: "19901"
    });
    await p.getByLabel(/Save anyway/).check();
    await submit(page);
    await toast(page, "Household added. Saved with USPS warnings.");
    await expect(p.getByText("Missing unit number").first()).toBeVisible();
  });

  test("when Smarty is down the address is saved unchecked, and says so", async ({
    page,
    db
  }) => {
    await openForm(page);
    const p = pane(page);
    await p.getByLabel("Card name").fill("Checked Later");
    await fillAddress(page, {
      line1: "1 Smarty Down Rd",
      city: "Dover",
      state: "de",
      zip: "19901"
    });
    await submit(page);
    await toast(
      page,
      "Household added. We couldn't check this address right now."
    );
    await expect(p.getByText("Not verified").first()).toBeVisible();

    const saved = await db.query.households.findFirst({
      where: eq(households.cardName, "Checked Later"),
      with: { addresses: true }
    });
    expect(saved!.addresses).toMatchObject([
      {
        line1: "1 Smarty Down Rd",
        state: "DE",
        verification: "Unverified",
        verifiedAt: null
      }
    ]);
  });

  test("saves a vacation address", async ({ page, db }) => {
    await openForm(page);
    const p = pane(page);
    await p.getByLabel("Card name").fill("Snowbirds");
    await fillAddress(page, {
      line1: "2 Palm Way",
      city: "Naples",
      state: "FL",
      zip: "34102"
    });
    await p.getByLabel("Type").selectOption("Vacation");
    await submit(page);
    await toast(page, "Household added.");
    await expect(p.getByText(/^Vacation · Admin/)).toBeVisible();

    const saved = await db.query.households.findFirst({
      where: eq(households.cardName, "Snowbirds"),
      with: { addresses: true }
    });
    expect(saved!.addresses).toMatchObject([
      { homeType: "Vacation", isCurrent: true }
    ]);
  });

  test("the server refuses a blank card name, a bad email and an unknown status", async ({
    page,
    db
  }) => {
    await openForm(page);
    const p = pane(page);
    await skipBrowserChecks(page);
    // Passes the browser's email check but not the server's.
    await p.getByLabel("Email").fill("nia@example");
    await p.getByLabel("Status").evaluate((s) => {
      if (s instanceof HTMLSelectElement) s.add(new Option("Deleted"));
    });
    await p.getByLabel("Status").selectOption("Deleted");
    await submit(page);

    await expect(p.getByText("Card name is required.")).toBeVisible();
    await expect(
      p.getByText("That doesn't look like an email address.")
    ).toBeVisible();
    await expect(p.getByText("Unknown status.")).toBeVisible();
    await expect(p.getByLabel("Card name")).toHaveAttribute(
      "aria-invalid",
      "true"
    );
    await expect(p.getByLabel("Email")).toHaveValue("nia@example");
    expect(await db.$count(households)).toBe(fixtureCount);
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
