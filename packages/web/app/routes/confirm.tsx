import {
  addresses,
  confirmationRequests,
  eq,
  households
} from "@christmas-cards/db";
import { data, Form, Link, useNavigation, useSearchParams } from "react-router";

import type { Route } from "./+types/confirm";

import { AddressFields, HiddenAddress } from "~/components/AddressFields";
import {
  currentYear,
  formatAddress,
  mailingAddress,
  type AddressLike
} from "~/lib/address";
import { cloudflareContext, dbContext } from "~/lib/context";
import { addressFromForm, missingAddressFields } from "~/lib/household-form";
import { recordResponse, replaceAddress } from "~/lib/households.server";
import { greetingTitle, shareMeta } from "~/lib/share-meta";
import { verifyAddress, type VerifiedAddress } from "~/lib/smarty.server";

// The root's share card, with the page's own path. Household details stay out:
// link previews are fetched by the messaging app's servers.
export const meta: Route.MetaFunction = ({ matches, location }) => {
  const root = matches[0].loaderData;
  if (!root) return [{ title: "Confirm your address" }];
  return shareMeta({
    origin: root.origin,
    path: location.pathname,
    title: greetingTitle(root.fromName)
  });
};

async function findHousehold(
  context: Route.LoaderArgs["context"],
  token: string
) {
  const db = context.get(dbContext);
  const household = await db.query.households.findFirst({
    where: eq(households.confirmToken, token),
    columns: { id: true, cardName: true, email: true, phone: true },
    with: {
      addresses: {
        where: eq(addresses.isCurrent, true),
        columns: {
          line1: true,
          line2: true,
          city: true,
          state: true,
          zip: true,
          homeType: true
        }
      },
      requests: {
        where: eq(confirmationRequests.year, currentYear()),
        columns: { respondedAt: true }
      }
    }
  });
  if (!household) throw data("Not found", { status: 404 });
  return household;
}

export async function loader({ params, context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  const h = await findHousehold(context, params.token);
  return {
    fromName: env.EMAIL_FROM_NAME,
    cardName: h.cardName,
    address: mailingAddress(h.addresses) ?? null,
    hasEmail: Boolean(h.email),
    hasPhone: Boolean(h.phone),
    alreadyResponded: Boolean(h.requests[0]?.respondedAt)
  };
}

type ActionResult =
  | { step: "done"; response: "Confirmed" | "Updated"; address?: AddressLike }
  | { step: "review"; address: VerifiedAddress; entered: AddressLike }
  | {
      step: "fix";
      message: string;
      entered: AddressLike;
      canSaveAnyway: boolean;
    };

export async function action({
  params,
  request,
  context
}: Route.ActionArgs): Promise<ActionResult> {
  const { env } = context.get(cloudflareContext);
  const db = context.get(dbContext);
  const household = await findHousehold(context, params.token);
  const form = await request.formData();
  const intent = String(form.get("intent"));
  const contact = {
    email: String(form.get("email") ?? "").trim() || undefined,
    phone: String(form.get("phone") ?? "").trim() || undefined
  };
  const year = currentYear();

  if (intent === "confirm") {
    await recordResponse(db, household.id, year, "Confirmed", contact);
    return { step: "done", response: "Confirmed" };
  }

  const entered = addressFromForm(form);
  if (missingAddressFields(entered)) {
    return {
      step: "fix",
      message: "Please fill in street, city, state and ZIP.",
      entered,
      canSaveAnyway: false
    };
  }
  const result = await verifyAddress(env, entered);

  const save = async (address: VerifiedAddress) => {
    await replaceAddress(db, household.id, address, "Home", "Household");
    await recordResponse(db, household.id, year, "Updated", contact);
    return { step: "done" as const, response: "Updated" as const, address };
  };

  if (intent === "check") {
    if (result.status === "verified" || result.status === "unverified") {
      return { step: "review", address: result.address, entered };
    }
    return {
      step: "fix",
      message: result.message,
      entered,
      canSaveAnyway: true
    };
  }

  if (intent === "save") {
    // Re-checked on save so a tampered form can't mark an address verified.
    if (result.status === "verified" || result.status === "unverified") {
      return save(result.address);
    }
    return {
      step: "fix",
      message: result.message,
      entered,
      canSaveAnyway: true
    };
  }

  if (intent === "save-anyway") {
    if (result.status === "no_match") {
      return save({
        ...entered,
        state: entered.state.toUpperCase(),
        line2: entered.line2 || null,
        verification: "No Match",
        dpvMatchCode: "N",
        vacant: false,
        noStat: false
      });
    }
    return save(result.address);
  }

  throw data("Unknown action", { status: 400 });
}

function ContactFields({
  hasEmail,
  hasPhone
}: {
  hasEmail: boolean;
  hasPhone: boolean;
}) {
  if (hasEmail && hasPhone) return null;
  return (
    <fieldset className="contact">
      <legend>So we can reach you next year (optional)</legend>
      {!hasEmail && (
        <label>
          Email
          <input name="email" type="email" autoComplete="email" />
        </label>
      )}
      {!hasPhone && (
        <label>
          Phone
          <input name="phone" type="tel" autoComplete="tel" />
        </label>
      )}
    </fieldset>
  );
}

export default function Confirm({
  loaderData,
  actionData
}: Route.ComponentProps) {
  const { fromName, cardName, address, hasEmail, hasPhone, alreadyResponded } =
    loaderData;
  const [params] = useSearchParams();
  const busy = useNavigation().state !== "idle";
  const updating = params.has("update") || !address;

  if (actionData?.step === "done") {
    return (
      <Festive fromName={fromName}>
        <h1>Thank you!</h1>
        {actionData.response === "Confirmed" ? (
          <p>We'll keep sending cards to the address we have.</p>
        ) : (
          <>
            <p>We've updated your address to:</p>
            <Address address={actionData.address!} />
          </>
        )}
      </Festive>
    );
  }

  if (actionData?.step === "review") {
    const changed =
      formatAddress(actionData.address).join("|").toLowerCase() !==
      formatAddress({
        ...actionData.entered,
        state: actionData.entered.state.toUpperCase()
      })
        .join("|")
        .toLowerCase();
    return (
      <Festive fromName={fromName}>
        <h1>Is this right?</h1>
        <p>
          {actionData.address.verification === "Unverified"
            ? "We'll save your address as you entered it:"
            : changed
              ? "We matched your address with the Postal Service. This is how it'll appear on the envelope:"
              : "Looks good. This is how it'll appear on the envelope:"}
        </p>
        <Address address={actionData.address} />
        <Form method="post" className="stack">
          <HiddenAddress address={actionData.address} />
          <ContactFields hasEmail={hasEmail} hasPhone={hasPhone} />
          <div className="actions">
            <button name="intent" value="save" disabled={busy}>
              Yes, use this address
            </button>
            <Link to="?update" className="button secondary">
              Start over
            </Link>
          </div>
        </Form>
      </Festive>
    );
  }

  return (
    <Festive fromName={fromName}>
      <h1>Holiday card address check</h1>
      <p className="muted">For {cardName}</p>
      {alreadyResponded && (
        <p className="note">
          You've already confirmed this year. Thanks! You can still update it
          below.
        </p>
      )}
      {!updating && address ? (
        <>
          <p>
            We're updating our holiday card list. Is this still your mailing
            address?
          </p>
          <Address address={address} />
          <Form method="post" className="stack">
            <ContactFields hasEmail={hasEmail} hasPhone={hasPhone} />
            <div className="actions">
              <button name="intent" value="confirm" disabled={busy}>
                Yes, that's right
              </button>
              <Link to="?update" className="button secondary">
                No, it's changed
              </Link>
            </div>
          </Form>
        </>
      ) : (
        <>
          <p>
            {address
              ? "What's your new mailing address?"
              : "We don't have a mailing address for you. Where should we send your card?"}
          </p>
          {actionData?.step === "fix" && (
            <p className="error" role="alert">
              {actionData.message}
            </p>
          )}
          <Form method="post" className="stack">
            <AddressFields
              defaults={actionData?.step === "fix" ? actionData.entered : null}
            />
            <ContactFields hasEmail={hasEmail} hasPhone={hasPhone} />
            <div className="actions">
              <button name="intent" value="check" disabled={busy}>
                {busy ? "Checking…" : "Continue"}
              </button>
              {actionData?.step === "fix" && actionData.canSaveAnyway && (
                <button
                  name="intent"
                  value="save-anyway"
                  className="secondary"
                  disabled={busy}
                >
                  Save it as I typed it
                </button>
              )}
              {address && (
                <Link to="." className="button secondary">
                  Cancel
                </Link>
              )}
            </div>
          </Form>
        </>
      )}
    </Festive>
  );
}

function Address({ address }: { address: AddressLike }) {
  return (
    <address className="address-card">
      {formatAddress(address).map((line) => (
        <div key={line}>{line}</div>
      ))}
    </address>
  );
}

/** Snowflakes for the background: fixed positions, so server and browser agree. */
const FLAKES = [
  [4, 0, 11, "❄"],
  [12, 6, 14, "❅"],
  [21, 2, 9, "❆"],
  [30, 9, 13, "❄"],
  [38, 4, 10, "❅"],
  [47, 11, 15, "❆"],
  [55, 1, 12, "❄"],
  [63, 7, 9, "❅"],
  [71, 3, 14, "❆"],
  [79, 10, 11, "❄"],
  [87, 5, 13, "❅"],
  [95, 8, 10, "❆"]
] as const;

/** The festive frame around every step of the confirm page. */
function Festive({
  fromName,
  children
}: {
  fromName: string;
  children: React.ReactNode;
}) {
  return (
    <div className="festive">
      <div className="snow" aria-hidden>
        {FLAKES.map(([left, delay, duration, flake], i) => (
          <span
            key={i}
            style={{
              left: `${left}%`,
              animationDelay: `-${delay}s`,
              animationDuration: `${duration}s`
            }}
          >
            {flake}
          </span>
        ))}
      </div>
      <main className="festive-card">
        <div className="candy-cane" aria-hidden />
        <header className="festive-header" aria-hidden>
          <span className="festive-tree">🎄</span>
          <span className="festive-greeting">Season's Greetings</span>
          {fromName && <span className="festive-from">from {fromName}</span>}
          <span className="festive-kicker">
            ❄ {currentYear()} Holiday Cards ❄
          </span>
        </header>
        <div className="festive-body">{children}</div>
        <footer className="festive-footer" aria-hidden>
          🎄 ❄ 🎁 ❄ 🎄
        </footer>
        <div className="candy-cane" aria-hidden />
      </main>
    </div>
  );
}
