import {
  addresses,
  asc,
  confirmationRequests,
  eq,
  households,
  inArray,
  sendDecisions
} from "@address-book/db";
import { Form, Link, useNavigation } from "react-router";

import type { Route } from "./+types/send";

import { currentYear, mailingAddress } from "~/lib/address";
import { cloudflareContext, dbContext } from "~/lib/context";
import { sendConfirmEmail } from "~/lib/email.server";
import { upsertRequest } from "~/lib/households.server";
import { willSend } from "~/lib/send-list";

async function audience(context: Route.LoaderArgs["context"]) {
  const db = context.get(dbContext);
  const year = currentYear();
  const candidates = await db.query.households.findMany({
    where: inArray(households.status, ["Active", "NeedsAddress"]),
    orderBy: asc(households.id),
    with: {
      addresses: { where: eq(addresses.isCurrent, true) },
      requests: { where: eq(confirmationRequests.year, year) },
      sendDecisions: { where: eq(sendDecisions.year, year) }
    }
  });
  // Only ask households that are on this year's card list.
  const all = candidates.filter((h) =>
    willSend(h.status, h.sendDecisions[0]?.decision)
  );
  const withEmail = all.filter((h) => h.email);
  const toAsk = withEmail.filter(
    (h) => !h.requests[0]?.sentAt && !h.requests[0]?.respondedAt
  );
  const toRemind = withEmail.filter(
    (h) => h.requests[0]?.sentAt && !h.requests[0]?.respondedAt
  );
  const noEmail = all.filter((h) => !h.email);
  return { year, toAsk, toRemind, noEmail };
}

const summary = (h: {
  id: string;
  cardName: string;
  email: string | null;
}) => ({
  id: h.id,
  cardName: h.cardName,
  email: h.email
});

export async function loader({ context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  const { year, toAsk, toRemind, noEmail } = await audience(context);
  return {
    year,
    mode: env.EMAIL_MODE === "send" ? "send" : "log",
    toAsk: toAsk.map(summary),
    toRemind: toRemind.map(summary),
    noEmail: noEmail.map(summary)
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cloudflareContext);
  const db = context.get(dbContext);
  const form = await request.formData();
  const kind = form.get("intent") === "remind" ? "reminder" : "request";
  if (form.get("reviewed") !== "on") {
    return { error: "Tick the box to confirm you've reviewed the list." };
  }
  const { year, toAsk, toRemind } = await audience(context);
  const list = kind === "reminder" ? toRemind : toAsk;

  const results: { cardName: string; email: string; outcome: string }[] = [];
  for (const h of list) {
    const outcome = await sendConfirmEmail(
      env,
      {
        cardName: h.cardName,
        email: h.email!,
        confirmToken: h.confirmToken,
        address: mailingAddress(h.addresses)
      },
      kind
    );
    if (outcome.ok && !outcome.logged) {
      const now = new Date();
      await upsertRequest(
        db,
        h.id,
        year,
        kind === "reminder" ? { remindedAt: now } : { sentAt: now }
      );
    }
    results.push({
      cardName: h.cardName,
      email: h.email!,
      outcome: outcome.ok
        ? outcome.logged
          ? "Logged (not sent)"
          : "Sent"
        : `Failed: ${outcome.error}`
    });
  }
  return { kind, results };
}

export default function SendPage({
  loaderData,
  actionData
}: Route.ComponentProps) {
  const { year, mode, toAsk, toRemind, noEmail } = loaderData;
  const busy = useNavigation().state !== "idle";

  return (
    <main className="send">
      <h1>Confirmation emails for {year}</h1>
      {mode === "log" ? (
        <p className="note">
          Email mode is <strong>log</strong>: emails are printed to the server
          log and nothing is sent or recorded. Set <code>EMAIL_MODE</code> to{" "}
          <code>send</code> to send for real.
        </p>
      ) : (
        <p className="note warn">
          Email mode is <strong>send</strong>: these go to real inboxes.
        </p>
      )}

      {actionData && "error" in actionData && (
        <p className="error">{actionData.error}</p>
      )}
      {actionData?.results && (
        <section>
          <h2>
            {actionData.kind === "reminder" ? "Reminders" : "Requests"}: results
          </h2>
          {actionData.results.length === 0 ? (
            <p className="muted">Nobody to email.</p>
          ) : (
            <ul>
              {actionData.results.map((r) => (
                <li key={r.email + r.cardName}>
                  {r.cardName} &lt;{r.email}&gt;: {r.outcome}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <Batch
        title="First request"
        intent="ask"
        description={`Households on the ${year} card list with an email who haven't been asked or answered yet.`}
        list={toAsk}
        busy={busy}
      />
      <Batch
        title="Reminder"
        intent="remind"
        description={`Households on the ${year} card list we've emailed who haven't answered yet.`}
        list={toRemind}
        busy={busy}
      />

      <section>
        <h2>No email on file ({noEmail.length})</h2>
        <p className="small muted">
          Text these households their confirm link from their page, or add an
          email.
        </p>
        <ul className="columns">
          {noEmail.map((h) => (
            <li key={h.id}>
              <Link to={`/admin/households/${h.id}`}>{h.cardName}</Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function Batch({
  title,
  intent,
  description,
  list,
  busy
}: {
  title: string;
  intent: "ask" | "remind";
  description: string;
  list: { id: string; cardName: string; email: string | null }[];
  busy: boolean;
}) {
  return (
    <section>
      <h2>
        {title} ({list.length})
      </h2>
      <p className="small muted">{description}</p>
      {list.length > 0 && (
        <>
          <details>
            <summary>Who will get it</summary>
            <ul className="columns">
              {list.map((h) => (
                <li key={h.id}>
                  {h.cardName} <span className="muted">{h.email}</span>
                </li>
              ))}
            </ul>
          </details>
          <Form method="post" className="inline">
            <label className="checkbox">
              <input type="checkbox" name="reviewed" /> I've reviewed this list
            </label>
            <button name="intent" value={intent} disabled={busy}>
              Email {list.length} households
            </button>
          </Form>
        </>
      )}
    </section>
  );
}
