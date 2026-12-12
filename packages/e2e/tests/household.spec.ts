import { eq, households } from "@christmas-cards/db";
import type { Page } from "@playwright/test";

import { expect, H, pane, test, token, year } from "./fixtures.ts";

const open = (page: Page, id: string) => page.goto(`/admin/households/${id}`);
const section = (page: Page, title: string) =>
  page.locator("section", {
    has: page.getByRole("heading", { name: title, exact: true })
  });
const toast = (page: Page, text: string | RegExp) =>
  expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();

async function fillAddress(
  page: Page,
  a: { line1: string; line2?: string; city: string; state: string; zip: string }
) {
  await page.getByLabel("Street address").fill(a.line1);
  await page.getByLabel(/Apartment, suite or unit/).fill(a.line2 ?? "");
  await page.getByLabel("City").fill(a.city);
  await page.getByLabel("State", { exact: true }).fill(a.state);
  await page.getByLabel("ZIP").fill(a.zip);
}

test.describe("household page", () => {
  test("edits names and contact details", async ({ page }) => {
    await open(page, H.testers.id);
    await page.getByLabel("Card name").fill("The Testers Family");
    await page.getByLabel("Phone").fill("302-555-0100");
    await page.getByRole("button", { name: "Save changes" }).click();
    await toast(page, "Saved.");

    await page.reload();
    await expect(page.getByLabel("Card name")).toHaveValue(
      "The Testers Family"
    );
    await expect(page.getByLabel("Phone")).toHaveValue("302-555-0100");
  });

  test("Do not send status takes them off the list", async ({ page }) => {
    await open(page, H.testers.id);
    await expect(page.getByText("Sending", { exact: true })).toBeVisible();
    await pane(page).locator('select[name="status"]').selectOption("DoNotSend");
    await page.getByRole("button", { name: "Save changes" }).click();
    await toast(page, "Saved.");
    await expect(page.getByText("Off (status)")).toBeVisible();

    await page.goto("/admin");
    await expect(
      page.getByRole("checkbox", {
        name: `Send ${H.testers.name} a card in ${year}`
      })
    ).toBeDisabled();
  });

  test("skips and re-includes from the card list section", async ({ page }) => {
    await open(page, H.testers.id);
    await expect(page.getByText("Included by default")).toBeVisible();
    await page.getByRole("button", { name: `Skip ${year}` }).click();
    await expect(page.getByText("Skipped", { exact: true })).toBeVisible();
    await expect(page.getByText(/^Decided /)).toBeVisible();

    await page.getByRole("button", { name: `Send in ${year}` }).click();
    await expect(page.getByText("Sending", { exact: true })).toBeVisible();
  });

  test("a verified address replaces the old one", async ({ page }) => {
    await open(page, H.testers.id);
    await fillAddress(page, {
      line1: "50 New St",
      city: "Dover",
      state: "de",
      zip: "19901"
    });
    await page.getByRole("button", { name: "Check and save address" }).click();
    await toast(page, "Address verified and saved.");

    const current = section(page, "Mailing address");
    await expect(current.getByText("50 NEW ST")).toBeVisible();
    await expect(current.getByText("DOVER, DE 19901-0001")).toBeVisible();
    const history = section(page, "History");
    await expect(history.getByText("10 MAIN ST")).toBeVisible();
  });

  test("a building with units needs a unit number, or save anyway", async ({
    page
  }) => {
    await open(page, H.testers.id);
    await fillAddress(page, {
      line1: "1 Sunny Apartments",
      city: "Dover",
      state: "DE",
      zip: "19901"
    });
    await page.getByRole("button", { name: "Check and save address" }).click();
    await expect(page.getByText(/several units/)).toBeVisible();

    await page.getByLabel(/Save anyway/).check();
    await page.getByRole("button", { name: "Check and save address" }).click();
    await toast(page, "Saved with USPS warnings.");
    await expect(
      pane(page).getByText("Missing unit number").first()
    ).toBeVisible();
  });

  test("an address USPS can't find is saved only when forced", async ({
    page
  }) => {
    await open(page, H.testers.id);
    await fillAddress(page, {
      line1: "1 Nowhere Rd",
      city: "Dover",
      state: "DE",
      zip: "19901"
    });
    await page.getByRole("button", { name: "Check and save address" }).click();
    await expect(page.getByText(/couldn't find that address/)).toBeVisible();
    // The form keeps what was typed.
    await expect(page.getByLabel("Street address")).toHaveValue("1 Nowhere Rd");

    await page.getByLabel(/Save anyway/).check();
    await page.getByRole("button", { name: "Check and save address" }).click();
    await toast(page, "Saved with USPS warnings.");
    await expect(
      pane(page).getByText("USPS can't find this address").first()
    ).toBeVisible();
  });

  test("the server refuses a blank card name and a bad email", async ({
    page,
    db
  }) => {
    await open(page, H.testers.id);
    const names = page.locator("form", { has: page.getByLabel("Card name") });
    // Submit what the browser would refuse, to reach the server's checks.
    await names.evaluate((f: HTMLFormElement) => {
      f.noValidate = true;
    });
    await names.getByLabel("Card name").fill("");
    // Passes the browser's email check but not the server's.
    await names.getByLabel("Email", { exact: true }).fill("testers@example");
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(pane(page).getByText("Card name is required.")).toBeVisible();
    await expect(
      pane(page).getByText("That doesn't look like an email address.")
    ).toBeVisible();
    const saved = await db.query.households.findFirst({
      where: eq(households.id, H.testers.id)
    });
    expect(saved).toMatchObject({
      cardName: H.testers.name,
      email: H.testers.email
    });
  });

  test("when Smarty is down the address is saved unchecked, and says so", async ({
    page
  }) => {
    await open(page, H.testers.id);
    await fillAddress(page, {
      line1: "1 Smarty Down Rd",
      city: "Dover",
      state: "DE",
      zip: "19901"
    });
    await page.getByRole("button", { name: "Check and save address" }).click();
    await toast(page, "We couldn't check this address right now.");
    const current = section(page, "Mailing address");
    await expect(current.getByText("1 Smarty Down Rd")).toBeVisible();
    await expect(current.getByText("Not verified")).toBeVisible();
  });

  test("moves a second address to history", async ({ page }) => {
    await open(page, H.twoHomes.id);
    const beach = page.locator(".address-list li", { hasText: "1 BEACH RD" });
    await beach.getByRole("button", { name: "Move to history" }).click();
    await toast(page, "Address moved to history.");
    await expect(
      page.locator(".address-list.previous li", { hasText: "1 BEACH RD" })
    ).toBeVisible();
  });

  test("marks this year's card as sent", async ({ page }) => {
    await open(page, H.testers.id);
    await page
      .getByRole("button", { name: `Mark ${year} card as sent` })
      .click();
    await toast(page, `Marked ${year} card as sent.`);
    await expect(page.getByText(`${year}, ${year - 1}`)).toBeVisible();

    await page.getByRole("button", { name: `Unmark ${year} card` }).click();
    await toast(page, `Unmarked ${year} card.`);
  });

  test("marks a household confirmed by hand", async ({ page }) => {
    await open(page, H.testers.id);
    await expect(page.getByText("Not asked yet this year.")).toBeVisible();
    await page
      .getByRole("button", { name: `Mark confirmed for ${year}` })
      .click();
    await toast(page, `Marked confirmed for ${year}.`);
    await expect(
      pane(page).locator(".badge.response-Confirmed").first()
    ).toBeVisible();
  });

  test("replacing the link retires the old one", async ({ page }) => {
    await open(page, H.testers.id);
    const link = page.getByLabel("Confirm link");
    await expect(link).toHaveValue(
      new RegExp(`/confirm/${token(H.testers.id)}$`)
    );
    await page.getByRole("button", { name: "Replace link" }).click();
    await toast(page, /New confirm link created/);
    await expect(link).not.toHaveValue(new RegExp(token(H.testers.id)));
    const newUrl = await link.inputValue();

    const old = await page.request.get(`/confirm/${token(H.testers.id)}`);
    expect(old.status()).toBe(404);
    await page.goto(new URL(newUrl).pathname);
    await expect(page.getByText(`For ${H.testers.name}`)).toBeVisible();
  });
});
