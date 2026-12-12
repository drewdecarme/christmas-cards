import {
  addresses,
  asc,
  confirmationRequests,
  eq,
  households,
  sendDecisions,
  type SendDecision
} from "@christmas-cards/db";
import { useEffect, useRef } from "react";
import {
  Form,
  Link,
  Outlet,
  type ShouldRevalidateFunction,
  useFetcher,
  useFetchers,
  useLocation,
  useParams,
  useSearchParams
} from "react-router";

import type { Route } from "./+types/households";

import { Avatar, StatusBadge } from "~/components/admin";
import {
  addressFlags,
  currentYear,
  formatAddress,
  mailingAddress
} from "~/lib/address";
import { dbContext } from "~/lib/context";
import { isLockedOff, willSend } from "~/lib/send-list";

// "{year}" is filled in with the current year.
const FILTERS = {
  all: "All",
  "on-list": "On {year} list",
  skipped: "Skipped {year}",
  "not-reviewed": "Not reviewed {year}",
  unconfirmed: "Not confirmed this year",
  flagged: "USPS flags",
  "no-email": "Missing email",
  "needs-address": "Needs address",
  "needs-name": "Missing last name"
} as const;
type Filter = keyof typeof FILTERS;

export const shouldRevalidate: ShouldRevalidateFunction = ({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate
}) =>
  // Opening or closing a household doesn't change the list; filters and saves do.
  formMethod || currentUrl.search !== nextUrl.search
    ? defaultShouldRevalidate
    : false;

export async function loader({ request, context }: Route.LoaderArgs) {
  const db = context.get(dbContext);
  const year = currentYear();
  const url = new URL(request.url);
  const filter = (url.searchParams.get("filter") ?? "all") as Filter;
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();

  const all = await db.query.households.findMany({
    orderBy: asc(households.cardName),
    with: {
      addresses: { where: eq(addresses.isCurrent, true) },
      requests: { where: eq(confirmationRequests.year, year) },
      sendDecisions: { where: eq(sendDecisions.year, year) }
    }
  });

  const rows = all.map((h) => {
    const mailing = mailingAddress(h.addresses);
    const request = h.requests[0];
    const decision = h.sendDecisions[0]?.decision ?? null;
    const flags = h.addresses.flatMap((a) =>
      addressFlags(a).map((f) =>
        h.addresses.length > 1 ? `${a.homeType}: ${f}` : f
      )
    );
    return {
      id: h.id,
      cardName: h.cardName,
      contactOf: h.contactOf,
      status: h.status,
      email: h.email,
      lastName: h.lastName,
      lastConfirmedYear: h.lastConfirmedYear,
      decision,
      locked: isLockedOff(h.status),
      sending: willSend(h.status, decision),
      addressCount: h.addresses.length,
      mailing: mailing ? formatAddress(mailing).join(", ") : null,
      flags,
      thisYear: request?.response
        ? request.response
        : request?.sentAt
          ? "Asked"
          : null
    };
  });

  const matches: Record<Filter, (r: (typeof rows)[number]) => boolean> = {
    all: () => true,
    "on-list": (r) => r.sending,
    skipped: (r) => !r.locked && r.decision === "Skip",
    "not-reviewed": (r) => !r.locked && !r.decision,
    unconfirmed: (r) =>
      r.status === "Active" && !r.thisYear?.match(/Confirmed|Updated/),
    flagged: (r) => r.flags.length > 0,
    "no-email": (r) => !r.email && r.status !== "DoNotSend",
    "needs-address": (r) => r.status === "NeedsAddress" || !r.mailing,
    "needs-name": (r) => !r.lastName
  };
  const counts = Object.fromEntries(
    Object.keys(FILTERS).map((f) => [
      f,
      rows.filter(matches[f as Filter]).length
    ])
  ) as Record<Filter, number>;

  const visible = rows
    .filter(matches[filter] ?? matches.all)
    .filter(
      (r) =>
        !q ||
        r.cardName.toLowerCase().includes(q) ||
        r.mailing?.toLowerCase().includes(q) ||
        r.email?.toLowerCase().includes(q)
    );

  return { year, filter, q, counts, rows: visible };
}

export default function Households({ loaderData }: Route.ComponentProps) {
  const { year, filter, q, counts, rows } = loaderData;
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const selected = useParams().id;
  const adding = pathname === "/admin/households/new";
  const search = params.size ? `?${params}` : "";
  const withFilter = (f: string) => {
    const next = new URLSearchParams(params);
    if (f === "all") next.delete("filter");
    else next.set("filter", f);
    return { pathname, search: next.size ? `?${next}` : "" };
  };

  return (
    <div className={selected || adding ? "households split" : "households"}>
      <div className="list">
        <header className="page-header">
          <h1>
            Households <span className="badge total">{counts.all}</span>
          </h1>
          <p>Everyone on the holiday card list and where their card goes.</p>
        </header>

        <div className="toolbar">
          <div className="filters">
            {Object.entries(FILTERS).map(([key, label]) => (
              <Link
                key={key}
                to={withFilter(key)}
                className={key === filter ? "chip active" : "chip"}
              >
                {label.replace("{year}", String(year))}{" "}
                <span className="count">{counts[key as Filter]}</span>
              </Link>
            ))}
          </div>
          <Form className="search" action={pathname}>
            {filter !== "all" && (
              <input type="hidden" name="filter" value={filter} />
            )}
            <input
              name="q"
              type="search"
              placeholder="Search name, address, email"
              defaultValue={q}
            />
          </Form>
          <Link
            to={`/admin/households/new${search}`}
            className="button small"
            preventScrollReset
          >
            Add household
          </Link>
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Household</th>
                <th className="wide">Mailing address</th>
                <th className="wide">Status</th>
                <th className="wide send-col">
                  <label>
                    <SendAllCheckbox year={year} rows={rows} />
                    Send {year}
                  </label>
                </th>
                <th className="wide">Email</th>
                <th className="wide">{year}</th>
                <th className="wide">Last confirmed</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  className={[
                    r.id === selected && "selected",
                    r.status !== "Active" && "inactive"
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <td>
                    <Link
                      to={`/admin/households/${r.id}${search}`}
                      className="person"
                      preventScrollReset
                    >
                      <Avatar id={r.id} name={r.cardName} />
                      <span>
                        <span className="name">{r.cardName}</span>
                        <span className="muted small">
                          {r.contactOf}
                          {!r.lastName && (
                            <span className="warn">
                              {r.contactOf && " · "}no last name
                            </span>
                          )}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="wide">
                    {r.mailing ?? <span className="warn">No address</span>}
                    {r.addressCount > 1 && (
                      <span className="muted small">
                        {" "}
                        +{r.addressCount - 1} more
                      </span>
                    )}
                    {r.flags.map((f) => (
                      <div key={f} className="warn small">
                        ⚠ {f}
                      </div>
                    ))}
                  </td>
                  <td className="wide">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="wide send-col">
                    <SendCheckbox year={year} row={r} />
                  </td>
                  <td className="wide small">
                    {r.email ?? <span className="muted">—</span>}
                  </td>
                  <td className="wide">
                    {r.thisYear ? (
                      <span className={`badge response-${r.thisYear}`}>
                        {r.thisYear}
                      </span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="wide">
                    {r.lastConfirmedYear ?? <span className="muted">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && (
            <p className="muted empty">No households match.</p>
          )}
        </div>
      </div>

      {(selected || adding) && (
        <div className="pane">
          <Outlet />
        </div>
      )}
    </div>
  );
}

type Row = {
  id: string;
  cardName: string;
  status: string;
  locked: boolean;
  sending: boolean;
};

/**
 * Decisions still being saved, so checkboxes flip the moment they're clicked
 * instead of after the list reloads.
 */
function usePendingDecisions() {
  const pending = new Map<string, SendDecision>();
  for (const f of useFetchers()) {
    if (f.formAction !== "/admin/send-decisions" || !f.formData) continue;
    const decision = f.formData.get("decision") as SendDecision;
    for (const id of f.formData.getAll("id")) pending.set(String(id), decision);
  }
  return (r: Row) =>
    r.locked
      ? false
      : pending.has(r.id)
        ? pending.get(r.id) === "Send"
        : r.sending;
}

function SendCheckbox({ year, row }: { year: number; row: Row }) {
  const fetcher = useFetcher();
  const isSending = usePendingDecisions();
  return (
    <input
      type="checkbox"
      aria-label={`Send ${row.cardName} a card in ${year}`}
      title={
        row.locked
          ? `Status is ${row.status}: change it on the household page to send`
          : undefined
      }
      checked={isSending(row)}
      disabled={row.locked}
      onChange={(e) =>
        fetcher.submit(
          { id: row.id, decision: e.currentTarget.checked ? "Send" : "Skip" },
          // flushSync: render the pending state in this event, or React
          // resets the controlled checkbox before the transition lands.
          { method: "post", action: "/admin/send-decisions", flushSync: true }
        )
      }
    />
  );
}

/** Ticks or unticks every visible household that isn't locked off by status. */
function SendAllCheckbox({ year, rows }: { year: number; rows: Row[] }) {
  const fetcher = useFetcher();
  const isSending = usePendingDecisions();
  const ref = useRef<HTMLInputElement>(null);
  const open = rows.filter((r) => !r.locked);
  const ticked = open.filter(isSending).length;
  const all = open.length > 0 && ticked === open.length;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = ticked > 0 && !all;
  }, [ticked, all]);

  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={`Send ${year} cards to every household shown`}
      title={`${ticked} of ${open.length} shown are on the ${year} list`}
      checked={all}
      disabled={open.length === 0}
      onChange={() => {
        const form = new FormData();
        form.set("decision", all ? "Skip" : "Send");
        for (const r of open) form.append("id", r.id);
        fetcher.submit(form, {
          method: "post",
          action: "/admin/send-decisions",
          flushSync: true
        });
      }}
    />
  );
}
