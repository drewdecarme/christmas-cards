import { appendFileSync } from "node:fs";

import {
  addresses,
  eq,
  households,
  outbox,
  type Db
} from "@christmas-cards/db";
import { expect, test } from "@playwright/test";

import { openPreviewDb } from "./db.ts";
import { env } from "./env.ts";
import { receive, tagged } from "./gmail.ts";

import { wipe } from "../tests/seed.ts";

/**
 * The whole confirmation round trip on the deployed Preview, with nothing
 * simulated: a real email through Cloudflare Email Service to the CI Gmail,
 * the household follows its link, and a real Smarty lookup checks the new
 * address.
 *
 * The Preview's database belongs to this PR alone, so the test empties it
 * first. That also guarantees the send below reaches only this household.
 */

const year = new Date().getFullYear();
const id = crypto.randomUUID();
const token = crypto.randomUUID();
const cardName = `CI Run ${env.runTag}`;
let email: string;
let db: Db;
let close: () => Promise<void>;

test.beforeAll(async () => {
  email = tagged(`ci-${env.runTag}`);
  ({ db, close } = await openPreviewDb());
  await wipe(db);
  await db.insert(households).values({
    id,
    cardName,
    email,
    confirmToken: token
  });
  await db.insert(addresses).values({
    householdId: id,
    line1: "10 OLD ST",
    city: "WILMINGTON",
    state: "DE",
    zip: "19808-0001",
    source: "Admin",
    verification: "Match-Mailable",
    dpvMatchCode: "Y"
  });
});

test.afterAll(async () => {
  await close?.();
});

test("a household gets the email, follows it and updates its address", async ({
  page
}) => {
  test.setTimeout(6 * 60_000);

  // Send from the admin, exactly as in December.
  await page.goto("/admin/send");
  await expect(
    page.getByRole("heading", { name: "First request (1)" })
  ).toBeVisible();
  await page.getByLabel("I've reviewed this list").check();
  await page.getByRole("button", { name: "Email 1 households" }).click();
  await expect(page.getByText(`${cardName} <${email}>: Sent`)).toBeVisible();
  const [sent] = await db.select().from(outbox).where(eq(outbox.to, email));
  expect(sent?.status).toBe("Sent");

  // It arrives, from the right sender, and passes the receiver's checks.
  const { folder, mail } = await receive(email);
  const auth = [mail.headers.get("authentication-results") ?? []]
    .flat()
    .map(String)
    .join(" ");
  const result = (check: string) =>
    auth.match(new RegExp(`${check}=(\\w+)`))?.[1] ?? "none";
  const report = `Email to the CI Gmail landed in **${folder}** (dkim=${result("dkim")}, spf=${result("spf")}, dmarc=${result("dmarc")}).`;
  test.info().annotations.push({ type: "delivery", description: report });
  // For the run's summary page and the PR comment.
  for (const file of [
    process.env.GITHUB_STEP_SUMMARY,
    process.env.DELIVERY_REPORT
  ]) {
    if (file) appendFileSync(file, `${report}\n`);
  }
  if (folder === "Spam") {
    // Worth knowing, but Gmail's spam call isn't ours to make: a warning.
    console.log(`::warning title=Email went to spam::${report}`);
  }

  expect(mail.from?.value[0]?.address).toBe(
    "nice-list@christmas-cards.drewdecarme.com"
  );
  expect(mail.replyTo?.value[0]?.address, "has a Reply-To").toBeTruthy();
  expect(mail.subject).toBe(
    `Is this still your address? (${year} holiday cards)`
  );
  expect(result("dkim")).toBe("pass");
  expect(result("dmarc")).toBe("pass");

  // The link points at this Preview and is in both versions of the email.
  const link = mail.text?.match(/https:\/\/\S+\/confirm\/[\w-]+/)?.[0];
  expect(link).toBe(`${new URL(env.baseURL).origin}/confirm/${token}`);
  expect(mail.html || "").toContain(link);

  // The household answers: they've moved. Smarty checks the address for real.
  await page.goto(link!);
  await expect(page.getByText(`For ${cardName}`)).toBeVisible();
  await page.getByRole("link", { name: "No, it's changed" }).click();
  await page.getByLabel("Street address").fill("1600 Amphitheatre Pkwy");
  await page.getByLabel("City").fill("Mountain View");
  await page.getByLabel("State").fill("CA");
  await page.getByLabel("ZIP").fill("94043");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Is this right?" })
  ).toBeVisible();
  // "As you entered it" would mean Smarty wasn't reached.
  await expect(page.getByText("as you entered it")).toBeHidden();
  await expect(page.getByText("1600 AMPHITHEATRE PKWY")).toBeVisible();
  await page.getByRole("button", { name: "Yes, use this address" }).click();
  await expect(page.getByText("We've updated your address to:")).toBeVisible();

  // The admin shows the answer.
  await page.goto(`/admin/households/${id}`);
  const pane = page.locator(".pane");
  await expect(pane.locator(".badge.response-Updated").first()).toBeVisible();
  await expect(pane.getByText("1600 AMPHITHEATRE PKWY").first()).toBeVisible();
});
