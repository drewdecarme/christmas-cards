import {
  cardsSent,
  confirmationRequests,
  eq,
  outbox as outboxTable
} from "@christmas-cards/db";
import type { Page } from "@playwright/test";

import {
  confirmPath,
  expect,
  H,
  outbox,
  test,
  token,
  year
} from "./fixtures.ts";

const SENT = /a fresh link is on its way/;

async function requestLink(page: Page, email: string) {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Send me a new link" }).click();
}

/** The email goes out after the response, so give it a moment. */
const outboxSoon = (db: Parameters<typeof outbox>[0], to?: string) =>
  expect.poll(async () => (await outbox(db, to)).length, { timeout: 5_000 });

test.describe("home page", () => {
  test("greets visitors and links to the family sign-in", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Christmas Cards" })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Family sign-in →" })
    ).toHaveAttribute("href", "/admin");
  });

  test("says where this year's cards are", async ({ page, db }) => {
    // The seed has asked households this year.
    await page.goto("/");
    await expect(page.getByText("We're checking addresses now")).toBeVisible();

    await db.insert(cardsSent).values({ householdId: H.testers.id, year });
    await page.reload();
    await expect(page.getByText("cards are in the mail")).toBeVisible();

    await db.delete(cardsSent).where(eq(cardsSent.year, year));
    await db
      .delete(confirmationRequests)
      .where(eq(confirmationRequests.year, year));
    await page.reload();
    await expect(page.getByText("coming soon")).toBeVisible();
  });

  test("emails a household on the list its link again", async ({
    page,
    db
  }) => {
    await requestLink(page, `  ${H.testers.email.toUpperCase()} `);
    await expect(page.getByRole("status")).toContainText(SENT);

    await outboxSoon(db, H.testers.email).toBe(1);
    const [email] = await outbox(db, H.testers.email);
    expect(email.status).toBe("Sent");
    expect(email.householdId).toBe(H.testers.id);
    expect(confirmPath(email)).toBe(`/confirm/${token(H.testers.id)}`);
  });

  test("answers the same for an address we don't have, and sends nothing", async ({
    page,
    db
  }) => {
    await requestLink(page, "stranger@example.test");
    await expect(page.getByRole("status")).toContainText(SENT);

    // A real send in the same window proves the background work ran.
    await requestLink(page, H.updater.email);
    await outboxSoon(db).toBe(1);
    expect((await outbox(db))[0].to).toBe(H.updater.email);
  });

  test("doesn't email households we took off the list", async ({
    page,
    db
  }) => {
    await requestLink(page, H.moved.email);
    await expect(page.getByRole("status")).toContainText(SENT);
    await requestLink(page, H.doNotSend.email);
    await expect(page.getByRole("status")).toContainText(SENT);
    await requestLink(page, H.updater.email);
    await outboxSoon(db).toBe(1);
    expect((await outbox(db))[0].to).toBe(H.updater.email);
  });

  test("won't resend within minutes of the last email", async ({
    page,
    db
  }) => {
    await db.insert(outboxTable).values({
      householdId: H.testers.id,
      to: H.testers.email,
      kind: "request",
      subject: "s",
      text: "t",
      html: "h",
      status: "Sent",
      createdAt: new Date(Date.now() - 60 * 1000)
    });
    await requestLink(page, H.testers.email);
    await expect(page.getByRole("status")).toContainText(SENT);
    await requestLink(page, H.updater.email);
    await outboxSoon(db, H.updater.email).toBe(1);
    expect(await outbox(db, H.testers.email)).toHaveLength(1);
  });

  test("asks again when the address isn't one", async ({ page, db }) => {
    await page.goto("/");
    await page.getByLabel("Email", { exact: true }).fill("not an email");
    // Skip the browser's own check to reach the server's.
    await page
      .locator("form")
      .evaluate((f) => f.setAttribute("novalidate", ""));
    await page.getByRole("button", { name: "Send me a new link" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "That doesn't look like an email address."
    );
    expect(await outbox(db)).toHaveLength(0);
  });
});
