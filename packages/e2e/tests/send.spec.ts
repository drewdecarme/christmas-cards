import type { Page } from "@playwright/test";

import {
  confirmPath,
  decide,
  expect,
  H,
  outbox,
  pane,
  test,
  token,
  year
} from "./fixtures.ts";

const batch = (page: Page, title: string) =>
  page.locator("section", {
    has: page.getByRole("heading", {
      name: new RegExp(`^${title} \\(\\d+\\)$`)
    })
  });

async function send(page: Page, title: "First request" | "Reminder") {
  const section = batch(page, title);
  await section.getByLabel("I've reviewed this list").check();
  await section.getByRole("button", { name: /^Email \d+ households$/ }).click();
  await expect(page.getByRole("heading", { name: /: results$/ })).toBeVisible();
}

test.describe("confirmation emails", () => {
  test("shows who will be asked and reminded", async ({ page }) => {
    await page.goto("/admin/send");
    await expect(batch(page, "First request").getByRole("heading")).toHaveText(
      "First request (5)"
    );
    await expect(batch(page, "Reminder").getByRole("heading")).toHaveText(
      "Reminder (1)"
    );
    await expect(
      page.getByRole("heading", { name: "No email on file (1)" })
    ).toBeVisible();

    await batch(page, "First request").getByText("Who will get it").click();
    await expect(
      batch(page, "First request").getByText(H.testers.email)
    ).toBeVisible();
  });

  test("won't send until the list is marked reviewed", async ({ page, db }) => {
    await page.goto("/admin/send");
    await batch(page, "First request")
      .getByRole("button", { name: "Email 5 households" })
      .click();
    await expect(page.getByText("Tick the box to confirm")).toBeVisible();
    expect(await outbox(db)).toHaveLength(0);
  });

  test("first request emails everyone on the list who hasn't been asked", async ({
    page,
    db
  }) => {
    await page.goto("/admin/send");
    await send(page, "First request");
    await expect(
      page.getByText(`${H.testers.name} <${H.testers.email}>: Sent`)
    ).toBeVisible();

    const emails = await outbox(db);
    expect(emails.map((e) => e.to).sort()).toEqual(
      [H.testers, H.updater, H.needsAddress, H.vacant, H.twoHomes]
        .map((h) => h.email)
        .sort()
    );
    for (const e of emails) {
      expect(e.kind).toBe("request");
      expect(e.status).toBe("Sent");
      expect(e.sentAt).toBeInstanceOf(Date);
      expect(e.error).toBeNull();
      expect(e.subject).toBe(
        `Is this still your address? (${year} holiday cards)`
      );
    }

    const testers = emails.find((e) => e.to === H.testers.email)!;
    expect(testers.text).toContain(`right address for ${H.testers.name}`);
    expect(testers.text).toContain("10 MAIN ST");
    expect(testers.text).toContain("WILMINGTON, DE 19808-0001");
    expect(confirmPath(testers)).toBe(`/confirm/${token(H.testers.id)}`);
    expect(testers.html).toContain(`/confirm/${token(H.testers.id)}`);

    const noAddress = emails.find((e) => e.to === H.needsAddress.email)!;
    expect(noAddress.text).toContain(
      "We don't have a mailing address for you yet."
    );

    const twoHomes = emails.find((e) => e.to === H.twoHomes.email)!;
    expect(twoHomes.text).toContain("10 HOME ST");
    expect(twoHomes.text).not.toContain("BEACH");

    // Sent households move from "first request" to "reminder".
    await page.goto("/admin/send");
    await expect(batch(page, "First request").getByRole("heading")).toHaveText(
      "First request (0)"
    );
    await expect(batch(page, "Reminder").getByRole("heading")).toHaveText(
      "Reminder (6)"
    );
    await page.goto("/admin?filter=unconfirmed");
    await expect(
      page
        .getByRole("row", { name: new RegExp(H.testers.name) })
        .getByText("Asked")
    ).toBeVisible();
  });

  test("skipped households aren't emailed", async ({ page, db }) => {
    await decide(db, [H.updater.id, H.asked.id], "Skip");
    await page.goto("/admin/send");
    await expect(batch(page, "First request").getByRole("heading")).toHaveText(
      "First request (4)"
    );
    await expect(batch(page, "Reminder").getByRole("heading")).toHaveText(
      "Reminder (0)"
    );
    await send(page, "First request");
    const to = (await outbox(db)).map((e) => e.to);
    expect(to).not.toContain(H.updater.email);
    expect(to).toHaveLength(4);
  });

  test("reminders go only to households that haven't answered", async ({
    page,
    db
  }) => {
    await page.goto("/admin/send");
    await send(page, "Reminder");
    const emails = await outbox(db);
    expect(emails.map((e) => e.to)).toEqual([H.asked.email]);
    expect(emails[0].kind).toBe("reminder");
    expect(emails[0].subject).toBe(
      `Reminder: is this still your address? (${year} holiday cards)`
    );
    expect(emails[0].text).toContain("Just a quick reminder");
  });

  test("answering from the email confirms the address", async ({
    page,
    db
  }) => {
    await page.goto("/admin/send");
    await send(page, "First request");
    const [email] = await outbox(db, H.testers.email);

    await page.goto(confirmPath(email));
    await expect(page.getByText(`For ${H.testers.name}`)).toBeVisible();
    await expect(page.getByText("10 MAIN ST")).toBeVisible();
    await page.getByRole("button", { name: "Yes, that's right" }).click();
    await expect(
      page.getByRole("heading", { name: "Thank you!" })
    ).toBeVisible();

    await page.goto("/admin");
    await expect(
      page
        .getByRole("row", { name: new RegExp(H.testers.name) })
        .getByText("Confirmed")
    ).toBeVisible();
    // Confirmed households don't get a reminder.
    await page.goto("/admin/send");
    await batch(page, "Reminder").getByText("Who will get it").click();
    await expect(
      batch(page, "Reminder").getByText(H.testers.email)
    ).toBeHidden();
  });

  test("updating from the email changes the address", async ({ page, db }) => {
    await page.goto("/admin/send");
    await send(page, "First request");
    const [email] = await outbox(db, H.updater.email);

    await page.goto(confirmPath(email));
    await page.getByRole("link", { name: "No, it's changed" }).click();
    await page.getByLabel("Street address").fill("77 River Rd");
    await page.getByLabel("City").fill("Newark");
    await page.getByLabel("State").fill("de");
    await page.getByLabel("ZIP").fill("19711");
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(
      page.getByRole("heading", { name: "Is this right?" })
    ).toBeVisible();
    await expect(page.getByText(/We matched your address/)).toBeVisible();
    await expect(page.getByText("77 RIVER RD")).toBeVisible();
    await page.getByRole("button", { name: "Yes, use this address" }).click();
    await expect(
      page.getByText("We've updated your address to:")
    ).toBeVisible();

    await page.goto(`/admin/households/${H.updater.id}`);
    await expect(
      pane(page).locator(".badge.response-Updated").first()
    ).toBeVisible();
    await expect(pane(page).getByText("77 RIVER RD").first()).toBeVisible();
  });
});
