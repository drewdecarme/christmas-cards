import { fileURLToPath } from "node:url";

import {
  asc,
  createDb,
  eq,
  outbox as outboxTable,
  sendDecisions,
  type Db,
  type SendDecision
} from "@christmas-cards/db";
import { test as base, expect, type Page } from "@playwright/test";
import { getPlatformProxy } from "wrangler";

import { seed } from "./seed.ts";

export { expect };
export { H, token } from "./seed.ts";

export const year = new Date().getFullYear();

const web = (path: string) =>
  fileURLToPath(new URL(`../../web/${path}`, import.meta.url));

/**
 * The household side panel. The list stays on the page beside it with its
 * detail columns hidden, so page-wide lookups can hit hidden table cells.
 */
export const pane = (page: Page) => page.locator(".pane");

export type Email = typeof outboxTable.$inferSelect;

/** Emails in the outbox (Wrangler simulates delivery locally), oldest first. */
export async function outbox(db: Db, to?: string) {
  return db.query.outbox.findMany({
    where: to ? eq(outboxTable.to, to) : undefined,
    orderBy: asc(outboxTable.createdAt)
  });
}

/** The /confirm/... path from an email's text. */
export function confirmPath(email: Email) {
  const url = email.text.match(/https?:\/\/\S+\/confirm\/[\w-]+/)?.[0];
  expect(url, "email contains a confirm link").toBeTruthy();
  return new URL(url!).pathname;
}

/** Put households on or off this year's card list. */
export async function decide(db: Db, ids: string[], decision: SendDecision) {
  for (const householdId of ids) {
    await db
      .insert(sendDecisions)
      .values({ householdId, year, decision })
      .onConflictDoUpdate({
        target: [sendDecisions.householdId, sendDecisions.year],
        set: { decision, decidedAt: new Date() }
      });
  }
}

export const test = base.extend<{ freshData: void }, { db: Db }>({
  /**
   * The app's own database, opened directly. getPlatformProxy gives Node the
   * same D1 binding the app sees in its `e2e` environment, on the same local
   * files. Nothing goes through the app.
   */
  db: [
    // Playwright requires an object pattern here, even an empty one.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const proxy = await getPlatformProxy<{ DB: D1Database }>({
        configPath: web("wrangler.jsonc"),
        environment: "e2e",
        persist: { path: web(".wrangler/state/v3") }
      });
      await use(createDb(proxy.env.DB));
      await proxy.dispose();
    },
    { scope: "worker" }
  ],

  /** Every test starts from the same known households. */
  freshData: [
    async ({ db }, use) => {
      await seed(db);
      await use();
    },
    { auto: true }
  ]
});
