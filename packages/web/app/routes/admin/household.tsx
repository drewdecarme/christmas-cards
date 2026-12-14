import {
  addresses,
  and,
  cardsSent,
  confirmationRequests,
  desc,
  eq,
  households,
  sendDecisions
} from "@christmas-cards/db";
import {
  data,
  Form,
  Link,
  useFetcher,
  useLocation,
  useNavigation
} from "react-router";

import type { Route } from "./+types/household";

import { AddressFields } from "~/components/AddressFields";
import { Avatar, Section, StatusBadge, Toast } from "~/components/admin";
import { HouseholdFields } from "~/components/HouseholdFields";
import {
  addressFlags,
  currentYear,
  formatAddress,
  mailingAddress
} from "~/lib/address";
import { newConfirmToken } from "~/lib/confirm-token";
import { cloudflareContext, dbContext } from "~/lib/context";
import { confirmUrl } from "~/lib/email.server";
import { takeFlash } from "~/lib/flash.server";
import {
  addressFromForm,
  DETAIL_FIELD_NAMES,
  homeTypeFromForm,
  householdFromForm,
  missingAddressFields
} from "~/lib/household-form";
import {
  checkAddress,
  replaceAddress,
  upsertRequest
} from "~/lib/households.server";
import { isLockedOff, willSend } from "~/lib/send-list";

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const db = context.get(dbContext);
  const household = await db.query.households.findFirst({
    where: eq(households.id, params.id),
    with: {
      addresses: {
        orderBy: [desc(addresses.isCurrent), desc(addresses.createdAt)]
      },
      requests: { orderBy: desc(confirmationRequests.year) },
      cardsSent: { orderBy: desc(cardsSent.year) },
      sendDecisions: { orderBy: desc(sendDecisions.year) }
    }
  });
  if (!household) throw data("Household not found", { status: 404 });
  const flash = await takeFlash(request);
  return data(
    {
      household,
      confirmLink: confirmUrl(
        new URL(request.url).origin,
        household.confirmToken
      ),
      year: currentYear(),
      flash: flash.message
    },
    { headers: flash.headers }
  );
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const { env } = context.get(cloudflareContext);
  const db = context.get(dbContext);
  const id = params.id;
  const form = await request.formData();
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const intent = get("intent");
  const byId = eq(households.id, id);

  switch (intent) {
    case "update": {
      const { values, errors } = householdFromForm(form);
      if (Object.keys(errors).length) return data({ errors }, { status: 400 });
      await db.update(households).set(values).where(byId);
      return { ok: "Saved." };
    }
    case "add-address": {
      const entered = addressFromForm(form);
      if (missingAddressFields(entered)) {
        return {
          addressError: "Street, city, state and ZIP are required.",
          entered
        };
      }
      const checked = await checkAddress(
        env,
        entered,
        form.get("force") === "on"
      );
      if ("error" in checked) return { addressError: checked.error, entered };
      await replaceAddress(
        db,
        id,
        checked.address,
        homeTypeFromForm(form),
        "Admin"
      );
      return { ok: checked.note ?? "Address verified and saved." };
    }
    case "retire-address": {
      await db
        .update(addresses)
        .set({ isCurrent: false })
        .where(
          and(eq(addresses.id, get("addressId")), eq(addresses.householdId, id))
        );
      return { ok: "Address moved to history." };
    }
    case "toggle-card": {
      const year = Number(get("year"));
      const key = and(eq(cardsSent.householdId, id), eq(cardsSent.year, year));
      const existing = await db.query.cardsSent.findFirst({ where: key });
      if (existing) await db.delete(cardsSent).where(key);
      else await db.insert(cardsSent).values({ householdId: id, year });
      return {
        ok: existing ? `Unmarked ${year} card.` : `Marked ${year} card as sent.`
      };
    }
    case "confirm-manually": {
      const year = currentYear();
      await upsertRequest(db, id, year, {
        respondedAt: new Date(),
        response: "Confirmed"
      });
      await db.update(households).set({ lastConfirmedYear: year }).where(byId);
      return { ok: `Marked confirmed for ${year}.` };
    }
    case "new-link": {
      await db
        .update(households)
        .set({ confirmToken: newConfirmToken() })
        .where(byId);
      return { ok: "New confirm link created. The old one no longer works." };
    }
  }
  throw data("Unknown action", { status: 400 });
}

const date = (d: Date | string | null) =>
  d ? new Date(d).toLocaleDateString("en-US", { dateStyle: "medium" }) : "—";

export default function HouseholdPage({
  loaderData,
  actionData
}: Route.ComponentProps) {
  const { household: h, confirmLink, year, flash } = loaderData;
  const toast =
    (actionData && "ok" in actionData ? actionData.ok : null) ?? flash;
  const { search } = useLocation();
  const busy = useNavigation().state !== "idle";
  const sentThisYear = h.cardsSent.some((c) => c.year === year);
  const current = h.addresses.filter((a) => a.isCurrent);
  const mailing = mailingAddress(current);
  // The mailing address first, then any other current ones.
  current.sort((a, b) => Number(b === mailing) - Number(a === mailing));
  const previous = h.addresses.filter((a) => !a.isCurrent);
  const thisYear = h.requests.find((r) => r.year === year);
  const decision = h.sendDecisions.find((d) => d.year === year);
  const pastDecisions = h.sendDecisions.filter((d) => d.year !== year);

  return (
    <article className="detail">
      {toast && <Toast message={toast} />}

      <header className="detail-header">
        <Avatar id={h.id} name={h.cardName} />
        <div className="detail-title">
          <h1>{h.cardName}</h1>
          <p className="muted small">
            {[h.contactOf && `${h.contactOf}'s side`, h.relationship]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <StatusBadge status={h.status} />
        <Link
          to={`/admin${search}`}
          className="icon-button"
          aria-label="Close"
          preventScrollReset
        >
          ✕
        </Link>
      </header>

      <Section
        title={`${year} card list`}
        description="Everyone Active is on the list unless you skip them. Do not send and Moved are always off."
      >
        <SendToggle
          id={h.id}
          year={year}
          locked={isLockedOff(h.status)}
          sending={willSend(h.status, decision?.decision)}
          decidedAt={decision?.decidedAt ?? null}
        />
        {pastDecisions.length > 0 && (
          <p className="muted small">
            Earlier years:{" "}
            {pastDecisions.map((d) => `${d.year} ${d.decision}`).join(" · ")}
          </p>
        )}
      </Section>

      <Section
        title={`${year} confirmation`}
        description="The household's private link. It shows only their own address."
      >
        <p>
          {thisYear?.response ? (
            <>
              <span className={`badge response-${thisYear.response}`}>
                {thisYear.response === "OptedOut"
                  ? "Opted out"
                  : thisYear.response}
              </span>{" "}
              <span className="muted small">
                on {date(thisYear.respondedAt)}
              </span>
            </>
          ) : thisYear?.sentAt ? (
            <span className="muted">
              Emailed {date(thisYear.sentAt)}
              {thisYear.remindedAt && `, reminded ${date(thisYear.remindedAt)}`}
              . No answer yet.
            </span>
          ) : (
            <span className="muted">Not asked yet this year.</span>
          )}
        </p>
        {thisYear?.response === "OptedOut" && (
          <p className="small muted">
            They asked to come off the list, so their status is Do not send.
          </p>
        )}
        {thisYear?.changedFields?.length ? (
          <p className="small">
            They updated their{" "}
            {thisYear.changedFields
              .map((f) => DETAIL_FIELD_NAMES[f])
              .join(", ")}{" "}
            from their link.
          </p>
        ) : null}
        <input
          readOnly
          value={confirmLink}
          className="link"
          aria-label="Confirm link"
          onFocus={(e) => e.currentTarget.select()}
        />
        <Form method="post" className="inline">
          <button
            name="intent"
            value="confirm-manually"
            className="secondary small"
            disabled={busy}
          >
            Mark confirmed for {year}
          </button>
          <button
            name="intent"
            value="new-link"
            className="secondary small"
            disabled={busy}
          >
            Replace link
          </button>
        </Form>
      </Section>

      <Form method="post" key={h.updatedAt.toString()}>
        <HouseholdFields
          defaults={h}
          errors={actionData && "errors" in actionData ? actionData.errors : {}}
          actions={
            <button name="intent" value="update" disabled={busy}>
              Save changes
            </button>
          }
        />
      </Form>

      <Section
        title="Mailing address"
        description="Labels use the current Home address, or the first current one."
      >
        {current.length ? (
          <ul className="address-list">
            {current.map((a) => (
              <AddressItem
                key={a.id}
                address={a}
                busy={busy}
                isMailing={a === mailing && current.length > 1}
              />
            ))}
          </ul>
        ) : (
          <p className="warn">No current address.</p>
        )}
      </Section>

      <Section
        title="Add or replace an address"
        description="Checked with USPS through Smarty. It replaces the current address of the same type; the old one moves to history."
      >
        {actionData && "addressError" in actionData && (
          <p className="error">{actionData.addressError}</p>
        )}
        <Form method="post" className="stack">
          <AddressFields
            defaults={
              actionData && "entered" in actionData ? actionData.entered : null
            }
          />
          <div className="row">
            <label>
              Type
              <select name="homeType">
                <option>Home</option>
                <option>Vacation</option>
              </select>
            </label>
            <label className="checkbox">
              <input type="checkbox" name="force" /> Save anyway if USPS can't
              confirm it
            </label>
          </div>
          <div className="section-actions">
            <button name="intent" value="add-address" disabled={busy}>
              Check and save address
            </button>
          </div>
        </Form>
      </Section>

      <Section
        title="Cards sent"
        description="Years this household got a card."
      >
        <p>
          {h.cardsSent.length
            ? h.cardsSent
                .map((c) => `${c.year}${c.note ? ` (${c.note})` : ""}`)
                .join(", ")
            : "None recorded."}
        </p>
        <Form method="post">
          <input type="hidden" name="year" value={year} />
          <button
            name="intent"
            value="toggle-card"
            className="secondary small"
            disabled={busy}
          >
            {sentThisYear ? `Unmark ${year} card` : `Mark ${year} card as sent`}
          </button>
        </Form>
      </Section>

      <Section
        title="History"
        description="Past confirmation requests and previous addresses."
      >
        {h.requests.length ? (
          <table className="data compact">
            <thead>
              <tr>
                <th>Year</th>
                <th>Emailed</th>
                <th>Reminded</th>
                <th>Answered</th>
                <th>Response</th>
              </tr>
            </thead>
            <tbody>
              {h.requests.map((r) => (
                <tr key={r.id}>
                  <td>{r.year}</td>
                  <td>{date(r.sentAt)}</td>
                  <td>{date(r.remindedAt)}</td>
                  <td>{date(r.respondedAt)}</td>
                  <td>
                    {r.response === "OptedOut"
                      ? "Opted out"
                      : (r.response ?? "—")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">No confirmation requests yet.</p>
        )}
        {previous.length > 0 && (
          <ul className="address-list previous">
            {previous.map((a) => (
              <AddressItem key={a.id} address={a} busy={busy} />
            ))}
          </ul>
        )}
      </Section>
    </article>
  );
}

function SendToggle({
  id,
  year,
  locked,
  sending,
  decidedAt
}: {
  id: string;
  year: number;
  locked: boolean;
  sending: boolean;
  decidedAt: Date | null;
}) {
  const fetcher = useFetcher();
  // Show the new state while it saves.
  const pending = fetcher.formData?.get("decision");
  const on = locked ? false : pending ? pending === "Send" : sending;
  return (
    <fetcher.Form
      method="post"
      action="/admin/send-decisions"
      className="inline"
    >
      <input type="hidden" name="id" value={id} />
      <span className={on ? "badge response-Confirmed" : "badge"}>
        {locked ? "Off (status)" : on ? "Sending" : "Skipped"}
      </span>
      {!locked && (
        <button
          name="decision"
          value={on ? "Skip" : "Send"}
          className="secondary small"
          disabled={fetcher.state !== "idle"}
        >
          {on ? `Skip ${year}` : `Send in ${year}`}
        </button>
      )}
      <span className="muted small">
        {locked
          ? "Change the status below to put them back on the list."
          : decidedAt
            ? `Decided ${date(decidedAt)}`
            : "Included by default"}
      </span>
    </fetcher.Form>
  );
}

function AddressItem({
  address: a,
  busy,
  isMailing = false
}: {
  isMailing?: boolean;
  address: Route.ComponentProps["loaderData"]["household"]["addresses"][number];
  busy: boolean;
}) {
  return (
    <li>
      {isMailing && <span className="badge mailing">Mailing address</span>}
      <address>
        {formatAddress(a).map((line) => (
          <div key={line}>{line}</div>
        ))}
      </address>
      <p className="muted small">
        {a.homeType} · {a.source} · {a.verification ?? "Not checked"} · added{" "}
        {date(a.createdAt)}
      </p>
      {addressFlags(a).map((f) => (
        <div key={f} className="warn small">
          ⚠ {f}
        </div>
      ))}
      {a.isCurrent && (
        <Form method="post">
          <input type="hidden" name="addressId" value={a.id} />
          <button
            name="intent"
            value="retire-address"
            className="secondary small"
            disabled={busy}
          >
            Move to history
          </button>
        </Form>
      )}
    </li>
  );
}
