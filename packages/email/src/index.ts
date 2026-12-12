import { render } from "@react-email/render";
import { createElement } from "react";

import ConfirmEmail from "./emails/ConfirmEmail.tsx";
import { introText, type ConfirmEmailProps } from "./shared.ts";

export type { ConfirmEmailProps };

/**
 * The yearly "is this still your address?" email: subject, plain text and
 * HTML. Rendered per household when it's sent; sending is up to the caller.
 */
export async function renderConfirmEmail(props: ConfirmEmailProps) {
  const { kind, addressLines, confirmUrl, year, fromName } = props;
  const subject =
    kind === "reminder"
      ? `Reminder: is this still your address? (${year} holiday cards)`
      : `Is this still your address? (${year} holiday cards)`;
  const text = [
    "Hi!",
    "",
    introText(props),
    "",
    addressLines.length
      ? `Here's what we have:\n${addressLines.map((l) => `  ${l}`).join("\n")}`
      : "We don't have a mailing address for you yet.",
    "",
    `Confirm or update it here (takes 10 seconds): ${confirmUrl}`,
    "",
    `Thanks, and merry Christmas!\n${fromName}`
  ].join("\n");
  const html = await render(createElement(ConfirmEmail, props));
  return { subject, text, html };
}
