import type { Page } from "@playwright/test";

import { expect, H, pane, test, token } from "./fixtures.ts";

const visit = (page: Page, id: string) => page.goto(`/confirm/${token(id)}`);

async function enterAddress(
  page: Page,
  a: {
    line1: string;
    line2?: string;
    city?: string;
    state?: string;
    zip?: string;
  }
) {
  await page.getByLabel("Street address").fill(a.line1);
  await page.getByLabel(/Apartment, suite or unit/).fill(a.line2 ?? "");
  await page.getByLabel("City").fill(a.city ?? "Dover");
  await page.getByLabel("State").fill(a.state ?? "DE");
  await page.getByLabel("ZIP").fill(a.zip ?? "19901");
  await page.getByRole("button", { name: "Continue" }).click();
}

test.describe("household confirm page", () => {
  test("an unknown link is a 404", async ({ request }) => {
    const res = await request.get("/confirm/not-a-real-token");
    expect(res.status()).toBe(404);
  });

  test("greets them from us, by the sender name", async ({ page }) => {
    await visit(page, H.testers.id);
    // EMAIL_FROM_NAME in the e2e environment (.dev.vars.e2e).
    await expect(page.getByText("from The Card Testers")).toBeVisible();
  });

  test("unfurls as a share card without household details", async ({
    page,
    request
  }) => {
    await visit(page, H.testers.id);
    const meta = (key: string) =>
      page
        .locator(`meta[property="${key}"], meta[name="${key}"]`)
        .getAttribute("content");

    expect(await meta("og:title")).toBe(
      "Season's Greetings from The Card Testers"
    );
    expect(await meta("twitter:card")).toBe("summary_large_image");
    const image = await meta("og:image");
    expect(image).toMatch(/^http:\/\/[^/]+\/og-image\.png$/);
    const res = await request.get(image!);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");

    const head = await page.locator("head").innerHTML();
    expect(head).not.toContain(H.testers.name);
  });

  test("says when they've already answered this year", async ({ page }) => {
    await visit(page, H.confirmed.id);
    await expect(
      page.getByText("You've already confirmed this year")
    ).toBeVisible();
  });

  test("asks for missing contact details and saves them", async ({ page }) => {
    await visit(page, H.noEmail.id);
    await page.getByLabel("Email").fill("found@example.test");
    await page.getByRole("button", { name: "Yes, that's right" }).click();
    await expect(
      page.getByRole("heading", { name: "Thank you!" })
    ).toBeVisible();

    await page.goto(`/admin/households/${H.noEmail.id}`);
    await expect(
      pane(page).getByRole("textbox", { name: "Email" })
    ).toHaveValue("found@example.test");
  });

  test("a household with no address adds one and becomes Active", async ({
    page
  }) => {
    await visit(page, H.needsAddress.id);
    await expect(
      page.getByText(/We don't have a mailing address for you/)
    ).toBeVisible();
    await enterAddress(page, { line1: "4 Found St" });
    await page.getByRole("button", { name: "Yes, use this address" }).click();
    await expect(
      page.getByText("We've updated your address to:")
    ).toBeVisible();
    await expect(page.getByText("4 FOUND ST")).toBeVisible();

    await page.goto(`/admin/households/${H.needsAddress.id}`);
    await expect(
      page.locator(".detail-header").getByText("Active")
    ).toBeVisible();
  });

  test("a building with units asks for the unit number", async ({ page }) => {
    await visit(page, H.testers.id);
    await page.getByRole("link", { name: "No, it's changed" }).click();
    await enterAddress(page, { line1: "1 Sunny Apartments" });
    await expect(page.getByRole("alert")).toContainText("several units");
    // What they typed is kept.
    await expect(page.getByLabel("Street address")).toHaveValue(
      "1 Sunny Apartments"
    );

    await enterAddress(page, { line1: "1 Sunny Apartments", line2: "Apt 4B" });
    await expect(page.getByText("APT 4B")).toBeVisible();
    await page.getByRole("button", { name: "Yes, use this address" }).click();
    await expect(
      page.getByText("We've updated your address to:")
    ).toBeVisible();
  });

  test("an address USPS can't find can still be saved as typed", async ({
    page
  }) => {
    await visit(page, H.testers.id);
    await page.getByRole("link", { name: "No, it's changed" }).click();
    await enterAddress(page, { line1: "1 Nowhere Rd" });
    await expect(page.getByRole("alert")).toContainText(
      "couldn't find that address"
    );

    await page.getByRole("button", { name: "Save it as I typed it" }).click();
    await expect(
      page.getByText("We've updated your address to:")
    ).toBeVisible();
    await expect(page.getByText("1 Nowhere Rd")).toBeVisible();

    await page.goto(`/admin/households/${H.testers.id}`);
    await expect(
      pane(page).getByText("USPS can't find this address").first()
    ).toBeVisible();
  });

  test("if address checking is down, the address is saved as entered", async ({
    page
  }) => {
    await visit(page, H.testers.id);
    await page.getByRole("link", { name: "No, it's changed" }).click();
    await enterAddress(page, { line1: "1 Smarty Down St" });
    await expect(
      page.getByText("We'll save your address as you entered it:")
    ).toBeVisible();
    await page.getByRole("button", { name: "Yes, use this address" }).click();
    await expect(
      page.getByText("We've updated your address to:")
    ).toBeVisible();
  });

  test("start over and cancel go back", async ({ page }) => {
    await visit(page, H.testers.id);
    await page.getByRole("link", { name: "No, it's changed" }).click();
    await expect(page).toHaveURL(/\?update/);
    await page.getByRole("link", { name: "Cancel" }).click();
    await expect(
      page.getByRole("button", { name: "Yes, that's right" })
    ).toBeVisible();

    await page.getByRole("link", { name: "No, it's changed" }).click();
    await enterAddress(page, { line1: "2 Second St" });
    await page.getByRole("link", { name: "Start over" }).click();
    await expect(page.getByLabel("Street address")).toHaveValue("");
  });

  test("they can correct their names and contact details", async ({ page }) => {
    await visit(page, H.testers.id);
    await page
      .getByRole("link", { name: "Name or contact info changed?" })
      .click();
    await expect(page.getByLabel("Name on the envelope")).toHaveValue(
      H.testers.name
    );
    await page.getByLabel("Name on the envelope").fill("");
    await page.getByLabel("Email").fill("not an email");
    // Skip the browser's own checks to reach the server's.
    await page
      .locator("form")
      .evaluate((f) => f.setAttribute("novalidate", ""));
    await page.getByRole("button", { name: "Save" }).click();
    await expect(
      page.getByText("Please tell us how to address your card.")
    ).toBeVisible();
    await expect(
      page.getByText("That doesn't look like an email address.")
    ).toBeVisible();

    await page.getByLabel("Name on the envelope").fill("Pat & Sam Tester");
    await page.getByLabel("Email").fill("pat@example.test");
    await page.getByLabel("Partner's first name").fill("Sam");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("We've updated your details")).toBeVisible();
    await expect(page.getByText("For Pat & Sam Tester")).toBeVisible();

    await page.goto(`/admin/households/${H.testers.id}`);
    await expect(
      pane(page).getByRole("textbox", { name: "Email" })
    ).toHaveValue("pat@example.test");
    await expect(
      pane(page).getByText(
        /They updated their card name, partner's first name, email/
      )
    ).toBeVisible();
  });

  test("they can opt out, and opt back in", async ({ page }) => {
    await visit(page, H.testers.id);
    await page.getByRole("link", { name: "Prefer not to get a card?" }).click();
    await page.getByRole("link", { name: "Never mind" }).click();
    await expect(
      page.getByRole("button", { name: "Yes, that's right" })
    ).toBeVisible();

    await page.getByRole("link", { name: "Prefer not to get a card?" }).click();
    await page
      .getByRole("button", { name: "Yes, take us off your list" })
      .click();
    await expect(
      page.getByText("We've taken you off our holiday card list")
    ).toBeVisible();

    await page.goto(`/admin/households/${H.testers.id}`);
    await expect(
      page.locator(".detail-header").getByText("Do not send", { exact: true })
    ).toBeVisible();
    await expect(pane(page).getByText("Opted out").first()).toBeVisible();

    await visit(page, H.testers.id);
    await expect(
      page.getByRole("heading", { name: "You're off our card list" })
    ).toBeVisible();
    await page.getByRole("button", { name: "Keep sending us cards" }).click();
    await expect(page.getByText("You're on our card list again")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Yes, that's right" })
    ).toBeVisible();

    await page.goto(`/admin/households/${H.testers.id}`);
    await expect(
      page.locator(".detail-header").getByText("Active")
    ).toBeVisible();
  });

  test("a Do Not Send we set isn't undone from the link", async ({ page }) => {
    await visit(page, H.doNotSend.id);
    await expect(
      page.getByRole("heading", { name: "You're off our card list" })
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Yes, that's right" }).click();

    await page.goto(`/admin/households/${H.doNotSend.id}`);
    await expect(
      page.locator(".detail-header").getByText("Do not send", { exact: true })
    ).toBeVisible();
  });
});
