import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { renderConfirmEmail, type ConfirmEmailProps } from "./index.ts";

const base: ConfirmEmailProps = {
  kind: "request",
  cardName: "The Testers",
  addressLines: ["10 MAIN ST", "WILMINGTON, DE 19808-0001"],
  confirmUrl: "https://cards.example.test/confirm/abc_123",
  year: 2026,
  fromName: "Drew & Heather"
};

describe("renderConfirmEmail", () => {
  test("a request names the year in the subject", async () => {
    const { subject } = await renderConfirmEmail(base);
    assert.equal(subject, "Is this still your address? (2026 holiday cards)");
  });

  test("a reminder says so in the subject, heading and text", async () => {
    const { subject, text, html } = await renderConfirmEmail({
      ...base,
      kind: "reminder"
    });
    assert.equal(
      subject,
      "Reminder: is this still your address? (2026 holiday cards)"
    );
    assert.match(text, /^Just a quick reminder: /m);
    assert.match(html, /Just a quick reminder/);
  });

  test("the text version has the household, address, link and sign-off", async () => {
    const { text } = await renderConfirmEmail(base);
    assert.match(text, /right address for The Testers\./);
    assert.match(text, /^ {2}10 MAIN ST$/m);
    assert.match(text, /^ {2}WILMINGTON, DE 19808-0001$/m);
    assert.match(
      text,
      /takes 10 seconds\): https:\/\/cards\.example\.test\/confirm\/abc_123$/m
    );
    assert.match(text, /merry Christmas!\nDrew & Heather$/);
  });

  test("the HTML has the address, the button link and the sign-off", async () => {
    const { html } = await renderConfirmEmail(base);
    assert.match(html, /^<!DOCTYPE html/);
    assert.match(html, /10 MAIN ST<br\/?>WILMINGTON, DE 19808-0001/);
    assert.match(
      html,
      /href="https:\/\/cards\.example\.test\/confirm\/abc_123"[^>]*>.*Confirm or update my address/s
    );
    assert.match(html, /Drew &amp; Heather/);
  });

  test("the header greets from the sender", async () => {
    const { html } = await renderConfirmEmail(base);
    assert.match(
      html,
      /Season(&#x27;|')s Greetings<\/h1>.*?>from <!-- -->Drew &amp; Heather</s
    );
  });

  test("without an address it says there isn't one", async () => {
    const { text, html } = await renderConfirmEmail({
      ...base,
      addressLines: []
    });
    assert.match(text, /We don't have a mailing address for you yet\./);
    assert.match(
      html,
      /We don(&#x27;|')t have a mailing address for you yet\./
    );
    assert.doesNotMatch(html, /WHERE YOUR CARD IS GOING/);
  });

  test("names and addresses are escaped in the HTML", async () => {
    const { html } = await renderConfirmEmail({
      ...base,
      cardName: '<img src=x onerror="alert(1)">',
      addressLines: ["<b>1 MAIN ST</b>"]
    });
    assert.doesNotMatch(html, /<img src=x/);
    assert.doesNotMatch(html, /<b>1 MAIN ST/);
    assert.match(html, /&lt;img src=x/);
  });
});
