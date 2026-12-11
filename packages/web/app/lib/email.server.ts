import { eq, outbox, type Db } from "@christmas-cards/db";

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

export function renderConfirmEmail(
  env: Env,
  origin: string,
  r: Recipient,
  kind: "request" | "reminder"
) {
  const url = confirmUrl(origin, r.confirmToken);
  const year = currentYear();
  const subject =
    kind === "reminder"
      ? `Reminder: is this still your address? (${year} holiday cards)`
      : `Is this still your address? (${year} holiday cards)`;
  const lines = r.address ? formatAddress(r.address) : [];
  const intro =
    kind === "reminder"
      ? `Just a quick reminder: we're getting our holiday card list ready and want to make sure we have the right address for ${r.cardName}.`
      : `We're getting our holiday card list ready and want to make sure we have the right address for ${r.cardName}.`;
  const text = [
    "Hi!",
    "",
    intro,
    "",
    lines.length
      ? `Here's what we have:\n${lines.map((l) => `  ${l}`).join("\n")}`
      : "We don't have a mailing address for you yet.",
    "",
    `Confirm or update it here (takes 10 seconds): ${url}`,
    "",
    `Thanks!\n${env.EMAIL_FROM_NAME}`
  ].join("\n");
  const esc = (s: string) =>
    s.replace(
      /[&<>"]/g,
      (ch) => `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot" }[ch]};`
    );
  const html = `<!doctype html><html><body style="font-family:Georgia,serif;font-size:16px;line-height:1.5;color:#222;max-width:520px">
<p>Hi!</p>
<p>${esc(intro)}</p>
${
  lines.length
    ? `<p>Here's what we have:</p><p style="padding:12px 16px;background:#f6f3ee;border-radius:8px">${lines.map(esc).join("<br>")}</p>`
    : "<p>We don't have a mailing address for you yet.</p>"
}
<p><a href="${esc(url)}" style="display:inline-block;padding:10px 18px;background:#1f5c45;color:#fff;border-radius:6px;text-decoration:none">Confirm or update my address</a></p>
<p>Thanks!<br>${esc(env.EMAIL_FROM_NAME)}</p>
</body></html>`;
  return { subject, text, html };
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
  const { subject, text, html } = renderConfirmEmail(env, origin, r, kind);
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
