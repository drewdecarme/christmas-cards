import { decide, expect, H, test, year } from "./fixtures.ts";

async function labels(request: import("@playwright/test").APIRequestContext) {
  const res = await request.get("/admin/export.csv");
  expect(res.ok()).toBeTruthy();
  expect(res.headers()["content-disposition"]).toContain(
    `holiday-card-labels-${year}.csv`
  );
  const rows = (await res.text())
    .replace(/^﻿/, "")
    .trim()
    .split("\r\n")
    .map((line) => line.split(","));
  return {
    header: rows[0],
    ids: rows.slice(1).map((r) => r[0]),
    rows: rows.slice(1)
  };
}

test.describe("labels export", () => {
  test("has one row per Active household on the list", async ({ request }) => {
    const { header, ids, rows } = await labels(request);
    expect(header).toEqual([
      "household_id",
      "card_name",
      "address_line_1",
      "address_line_2",
      "city",
      "state",
      "zip"
    ]);
    // Sorted by card name.
    expect(ids).toEqual([
      H.updater.id, // Alex Updater
      H.asked.id, // Already Asked
      H.confirmed.id, // Already Confirmed
      H.noEmail.id, // No Email Family
      H.testers.id, // The Testers
      H.vacant.id, // The Vacants
      H.twoHomes.id // Two Homes Family
    ]);
    // Two homes → the Home address goes on the label.
    expect(rows.find((r) => r[0] === H.twoHomes.id)?.[2]).toBe("10 HOME ST");
  });

  test("leaves out households skipped this year", async ({ request, db }) => {
    await decide(db, [H.testers.id, H.vacant.id], "Skip");
    const { ids } = await labels(request);
    expect(ids).not.toContain(H.testers.id);
    expect(ids).not.toContain(H.vacant.id);
    expect(ids).toHaveLength(5);
  });

  test("the sidebar link downloads the file", async ({ page }) => {
    await page.goto("/admin");
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: /Export labels/ }).click();
    expect((await download).suggestedFilename()).toBe(
      `holiday-card-labels-${year}.csv`
    );
  });
});
