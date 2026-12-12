import { eq, outbox, type Db } from "@christmas-cards/db";
import { renderConfirmEmail as renderEmail } from "@christmas-cards/email";

import { currentYear, formatAddress, type AddressLike } from "./address";

type Recipient = {
  householdId: string;
  cardName: string;
  email: string;
  confirmToken: string;
  address?: AddressLike;
};

/**
 * A household's confirm link on the site the admin is using (its origin, e.g.
 * https://christmas-cards.drewdecarme.com or a Preview's address), so links
 * are right in every environment without a setting.
 */
export function confirmUrl(origin: string, token: string): string {
  return new URL(`/confirm/${token}`, origin).toString();
}

/** The email for one household, rendered by @christmas-cards/email. */
export function renderConfirmEmail(
  env: Env,
  origin: string,
  r: Recipient,
  kind: "request" | "reminder"
) {
  return renderEmail({
    kind,
    cardName: r.cardName,
    addressLines: r.address ? formatAddress(r.address) : [],
    confirmUrl: confirmUrl(origin, r.confirmToken),
    year: currentYear(),
    fromName: env.EMAIL_FROM_NAME
  });
}

export type SendOutcome = { ok: true } | { ok: false; error: string };

/**
 * Send one confirmation email. Every email takes the same path, everywhere:
 *
 * 1. Write it to the outbox as Pending, so there's a record even if the
 *    Worker stops mid-send.
 * 2. Hand it to the EMAIL binding (Cloudflare Email Service).
 * 3. Mark the outbox row Sent, or Failed with the error.
 *
 * Whether mail really leaves is decided by the binding, not by this code:
 * running locally (dev, Playwright, CI), Wrangler simulates the binding and
 * nothing is delivered; deployed, it sends. Callers record the send on the
 * household only when `ok`.
 */
export async function sendConfirmEmail(
  env: Env,
  db: Db,
  origin: string,
  r: Recipient,
  kind: "request" | "reminder"
): Promise<SendOutcome> {
  const { subject, text, html } = await renderConfirmEmail(
    env,
    origin,
    r,
    kind
  );
  const [row] = await db
    .insert(outbox)
    .values({
      householdId: r.householdId,
      to: r.email,
      kind,
      subject,
      text,
      html,
      status: "Pending"
    })
    .returning({ id: outbox.id });

  let outcome: SendOutcome = { ok: true };
  if (!env.EMAIL_FROM) {
    outcome = { ok: false, error: "EMAIL_FROM is not set" };
  } else {
    try {
      await env.EMAIL.send({
        to: r.email,
        from: { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME },
        // The sending subdomain receives no mail, so replies go to a person.
        ...(env.EMAIL_REPLY_TO ? { replyTo: env.EMAIL_REPLY_TO } : {}),
        subject,
        text,
        html
      });
    } catch (error) {
      const e = error as { code?: string; message?: string };
      outcome = {
        ok: false,
        error: `${e.code ?? "error"}: ${e.message ?? String(error)}`
      };
    }
  }

  await db
    .update(outbox)
    .set(
      outcome.ok
        ? { status: "Sent", sentAt: new Date() }
        : { status: "Failed", error: outcome.error }
    )
    .where(eq(outbox.id, row.id));
  return outcome;
}
