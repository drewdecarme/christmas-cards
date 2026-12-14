import {
  addresses,
  cardsSent,
  confirmationRequests,
  eq,
  sendDecisions
} from "@christmas-cards/db";
import { Link } from "react-router";

import type { Route } from "./+types/overview";

import { currentYear } from "~/lib/address";
import { dbContext } from "~/lib/context";
import { DETAIL_FIELD_NAMES } from "~/lib/household-form";
import { summarize } from "~/lib/overview";

export const meta: Route.MetaFunction = () => [
  { title: "Overview · Christmas Cards" }
];

export async function loader({ context }: Route.LoaderArgs) {
  const db = context.get(dbContext);
  const year = currentYear();
  const all = await db.query.households.findMany({
    columns: { id: true, cardName: true, status: true, email: true },
    with: {
      addresses: { where: eq(addresses.isCurrent, true) },
      requests: { where: eq(confirmationRequests.year, year) },
      sendDecisions: { where: eq(sendDecisions.year, year) },
      cardsSent: { where: eq(cardsSent.year, year) }
    }
  });
  const overview = summarize(
    all.map((h) => ({
      id: h.id,
      cardName: h.cardName,
      status: h.status,
      email: h.email,
      addresses: h.addresses,
      decision: h.sendDecisions[0]?.decision ?? null,
      request: h.requests[0] ?? null,
      mailedThisYear: h.cardsSent.length > 0
    }))
  );
  return { year, ...overview };
}

const RESPONSE_LABELS = {
  Confirmed: "Confirmed",
  Updated: "Updated",
  OptedOut: "Opted out"
} as const;

const date = (d: Date | null) =>
  d ? new Date(d).toLocaleDateString("en-US", { dateStyle: "medium" }) : "";

export default function OverviewPage({ loaderData: o }: Route.ComponentProps) {
  const replied = o.replies.confirmed + o.replies.updated + o.replies.optedOut;
  const percent = o.replies.asked
    ? Math.round((replied / o.replies.asked) * 100)
    : 0;

  return (
    <main className="overview">
      <h1>{o.year} overview</h1>
      <p className="muted">
        Where this year's cards stand. Each number opens the households behind
        it.
      </p>

      <section aria-labelledby="ov-list">
        <h2 id="ov-list">Card list</h2>
        <div className="stats">
          <Stat
            label={`On the ${o.year} list`}
            value={o.list.onList}
            to="/admin?filter=on-list"
            primary
          />
          <Stat
            label="Not reviewed yet"
            value={o.list.notReviewed}
            to="/admin?filter=not-reviewed"
            hint="Counted as Send until unticked"
          />
          <Stat
            label="Skipped this year"
            value={o.list.skipped}
            to="/admin?filter=skipped"
          />
          <Stat
            label="Do not send or moved"
            value={o.list.lockedOff}
            to="/admin"
          />
        </div>
      </section>

      <section aria-labelledby="ov-replies">
        <h2 id="ov-replies">Address confirmations</h2>
        {o.replies.asked > 0 && (
          <div className="progress">
            <div
              className="progress-bar"
              role="progressbar"
              aria-label="Replies"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <span style={{ width: `${percent}%` }} />
            </div>
            <span className="small muted">
              {replied} of {o.replies.asked} emailed households replied (
              {percent}%)
            </span>
          </div>
        )}
        <div className="stats">
          <Stat
            label="Confirmed"
            value={o.replies.confirmed}
            to="/admin"
            tone="good"
          />
          <Stat
            label="Sent a new address"
            value={o.replies.updated}
            to="/admin"
            tone="good"
          />
          <Stat
            label="Waiting on a reply"
            value={o.replies.waiting}
            to="/admin/send"
            hint={
              o.replies.reminded
                ? `${o.replies.reminded} already reminded`
                : undefined
            }
            tone={o.replies.waiting ? "warn" : undefined}
          />
          <Stat
            label="Not emailed yet"
            value={o.replies.notAsked}
            to="/admin/send"
          />
          <Stat
            label="No email on file"
            value={o.replies.noEmail}
            to="/admin?filter=no-email"
          />
          <Stat
            label="Opted out"
            value={o.replies.optedOut}
            to="/admin"
            tone={o.replies.optedOut ? "bad" : undefined}
          />
        </div>
      </section>

      <section aria-labelledby="ov-mail">
        <h2 id="ov-mail">Mailing</h2>
        <div className="stats">
          <Stat
            label="Labels ready"
            value={o.addresses.ready}
            to="/admin/labels"
            primary
          />
          <Stat
            label="Missing an address"
            value={o.addresses.missing}
            to="/admin?filter=needs-address"
            tone={o.addresses.missing ? "warn" : undefined}
          />
          <Stat
            label="USPS flags"
            value={o.addresses.flagged}
            to="/admin?filter=flagged"
            tone={o.addresses.flagged ? "warn" : undefined}
          />
          <Stat label="Marked as mailed" value={o.mailed} to="/admin" />
        </div>
      </section>

      <section aria-labelledby="ov-recent">
        <h2 id="ov-recent">Recent replies</h2>
        {o.recent.length === 0 ? (
          <p className="muted">No replies yet this year.</p>
        ) : (
          <table className="data compact">
            <thead>
              <tr>
                <th>Household</th>
                <th>Reply</th>
                <th>Changed</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {o.recent.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link to={`/admin/households/${r.id}`}>{r.cardName}</Link>
                  </td>
                  <td>
                    {r.response ? (
                      <span className={`badge response-${r.response}`}>
                        {RESPONSE_LABELS[r.response]}
                      </span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="small">
                    {r.changedFields.length ? (
                      r.changedFields
                        .map((f) => DETAIL_FIELD_NAMES[f])
                        .join(", ")
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="small muted">{date(r.respondedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}

function Stat({
  label,
  value,
  to,
  hint,
  tone,
  primary
}: {
  label: string;
  value: number;
  to: string;
  hint?: string;
  tone?: "good" | "warn" | "bad";
  primary?: boolean;
}) {
  return (
    <Link
      to={to}
      className={["stat", tone && `stat-${tone}`, primary && "stat-primary"]
        .filter(Boolean)
        .join(" ")}
    >
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
      {hint && <span className="stat-hint">{hint}</span>}
    </Link>
  );
}
