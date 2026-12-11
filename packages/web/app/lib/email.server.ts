import { currentYear, formatAddress, type AddressLike } from "./address";

type Recipient = {
  cardName: string;
  email: string;
  confirmToken: string;
  address?: AddressLike;
};

export function confirmUrl(env: Env, token: string): string {
  return new URL(`/confirm/${token}`, env.APP_URL).toString();
}

export function renderConfirmEmail(
  env: Env,
  r: Recipient,
  kind: "request" | "reminder"
) {
  const url = confirmUrl(env, r.confirmToken);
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

export type SendOutcome =
  | { ok: true; logged: boolean }
  | { ok: false; error: string };

/**
 * Send (or, with EMAIL_MODE=log, just print) one confirmation email.
 * Callers record the send only when `ok && !logged`.
 */
export async function sendConfirmEmail(
  env: Env,
  r: Recipient,
  kind: "request" | "reminder"
): Promise<SendOutcome> {
  const { subject, text, html } = renderConfirmEmail(env, r, kind);
  if (env.EMAIL_MODE !== "send") {
    console.log(`[email:${kind}] to=${r.email} subject="${subject}"\n${text}`);
    return { ok: true, logged: true };
  }
  if (!env.EMAIL_FROM) return { ok: false, error: "EMAIL_FROM is not set" };
  try {
    await env.EMAIL.send({
      to: r.email,
      from: { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME },
      subject,
      text,
      html
    });
    return { ok: true, logged: false };
  } catch (error) {
    const e = error as { code?: string; message?: string };
    return {
      ok: false,
      error: `${e.code ?? "error"}: ${e.message ?? String(error)}`
    };
  }
}
