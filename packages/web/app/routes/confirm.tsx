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
import {
  addressFromForm,
  detailsFromForm,
  missingAddressFields,
  type HouseholdDetails
} from "~/lib/household-form";
import {
  optBackIn,
  optOut,
  recordResponse,
  replaceAddress,
  updateHouseholdDetails
} from "~/lib/households.server";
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
    columns: {
      id: true,
      cardName: true,
      firstName: true,
      lastName: true,
      firstName2: true,
      lastName2: true,
      email: true,
      phone: true,
      status: true
    },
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
        columns: { respondedAt: true, response: true }
      }
    }
  });
  if (!household) throw data("Not found", { status: 404 });
  return household;
}

export async function loader({ params, context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  const h = await findHousehold(context, params.token);
  const details: HouseholdDetails = {
    cardName: h.cardName,
    firstName: h.firstName,
    lastName: h.lastName,
    firstName2: h.firstName2,
    lastName2: h.lastName2,
    email: h.email,
    phone: h.phone
  };
  return {
    fromName: env.EMAIL_FROM_NAME,
    cardName: h.cardName,
    details,
    address: mailingAddress(h.addresses) ?? null,
    hasEmail: Boolean(h.email),
    hasPhone: Boolean(h.phone),
    alreadyResponded: Boolean(h.requests[0]?.respondedAt),
    // Only an opt-out made from this link this year; a Do Not Send set by us
    // isn't shown to the household.
    optedOut: h.status === "DoNotSend" && h.requests[0]?.response === "OptedOut"
  };
}

type ActionResult =
  | { step: "done"; response: "Confirmed" | "Updated"; address?: AddressLike }
  | { step: "details-saved"; changed: number }
  | {
      step: "details-error";
      values: HouseholdDetails;
      errors: Partial<Record<keyof HouseholdDetails, string>>;
    }
  | { step: "opted-out" }
  | { step: "opted-in" }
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

  if (intent === "details") {
    const { values, errors } = detailsFromForm(form);
    if (Object.keys(errors).length) {
      return { step: "details-error", values, errors };
    }
    const changed = await updateHouseholdDetails(
      db,
      household.id,
      year,
      values
    );
    return { step: "details-saved", changed: changed.length };
  }

  if (intent === "opt-out") {
    await optOut(db, household.id, year);
    return { step: "opted-out" };
  }

  if (intent === "opt-in") {
    // Only undoes the household's own opt-out, never one we set.
    if (
      household.status === "DoNotSend" &&
      household.requests[0]?.response === "OptedOut"
    ) {
      await optBackIn(db, household.id, year);
    }
    return { step: "opted-in" };
  }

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
  const {
    fromName,
    cardName,
    details,
    address,
    hasEmail,
    hasPhone,
    alreadyResponded,
    optedOut
  } = loaderData;
  const [params] = useSearchParams();
  const busy = useNavigation().state !== "idle";
  const updating = params.has("update") || !address;

  if (actionData?.step === "opted-out") {
    return (
      <Festive fromName={fromName}>
        <h1>Got it</h1>
        <p>
          We've taken you off our holiday card list. Thanks for letting us know,
          and happy holidays!
        </p>
      </Festive>
    );
  }

  if (optedOut && actionData?.step !== "opted-in") {
    return (
      <Festive fromName={fromName}>
        <h1>You're off our card list</h1>
        <p className="muted">For {cardName}</p>
        <p>You asked us not to send you a holiday card. Changed your mind?</p>
        <Form method="post" action="." className="stack">
          <div className="actions">
            <button name="intent" value="opt-in" disabled={busy}>
              Keep sending us cards
            </button>
          </div>
        </Form>
      </Festive>
    );
  }

  if (params.has("opt-out")) {
    return (
      <Festive fromName={fromName}>
        <h1>No card this year?</h1>
        <p className="muted">For {cardName}</p>
        <p>
          We'll take you off our holiday card list and stop asking for your
          address. You can change your mind from this same link.
        </p>
        <Form method="post" action="." className="stack">
          <div className="actions">
            <button name="intent" value="opt-out" disabled={busy}>
              Yes, take us off your list
            </button>
            <Link to="." className="button secondary">
              Never mind
            </Link>
          </div>
        </Form>
      </Festive>
    );
  }

  if (params.has("details") || actionData?.step === "details-error") {
    const values =
      actionData?.step === "details-error" ? actionData.values : details;
    const errors =
      actionData?.step === "details-error" ? actionData.errors : {};
    return (
      <Festive fromName={fromName}>
        <h1>Your details</h1>
        <p>Let us know if your name or contact info has changed.</p>
        <DetailsForm values={values} errors={errors} busy={busy} />
      </Festive>
    );
  }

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
        <p className="small">
          <Link to="?details">Name or contact info changed too?</Link>
        </p>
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
      {actionData?.step === "details-saved" && (
        <p className="note" role="status">
          {actionData.changed
            ? "Thanks! We've updated your details."
            : "Thanks! Nothing needed changing."}
        </p>
      )}
      {actionData?.step === "opted-in" && (
        <p className="note" role="status">
          Welcome back! You're on our card list again.
        </p>
      )}
      {alreadyResponded && actionData?.step !== "opted-in" && (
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
          <MoreOptions />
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
          {!address && <MoreOptions />}
        </>
      )}
    </Festive>
  );
}

/** The less common answers, under the main question. */
function MoreOptions() {
  return (
    <p className="more-options small">
      <Link to="?details">Name or contact info changed?</Link>
      <Link to="?opt-out">Prefer not to get a card?</Link>
    </p>
  );
}

const DETAIL_LABELS: Record<keyof HouseholdDetails, string> = {
  cardName: "Name on the envelope",
  firstName: "First name",
  lastName: "Last name",
  firstName2: "Partner's first name",
  lastName2: "Partner's last name",
  email: "Email",
  phone: "Phone"
};

/** The household's names and contact details, all editable. */
function DetailsForm({
  values,
  errors,
  busy
}: {
  values: HouseholdDetails;
  errors: Partial<Record<keyof HouseholdDetails, string>>;
  busy: boolean;
}) {
  const field = (
    name: keyof HouseholdDetails,
    props: React.InputHTMLAttributes<HTMLInputElement> = {}
  ) => (
    <label key={name}>
      {DETAIL_LABELS[name]}
      <input
        name={name}
        defaultValue={values[name] ?? ""}
        aria-invalid={errors[name] ? true : undefined}
        {...props}
      />
      {errors[name] && (
        <span className="error small" role="alert">
          {errors[name]}
        </span>
      )}
    </label>
  );
  return (
    <Form method="post" action="." className="stack">
      {field("cardName", { required: true })}
      <p className="small muted">
        Exactly as you'd like it on the envelope, e.g. "The Smith Family".
      </p>
      <div className="details-grid">
        {field("firstName", { autoComplete: "given-name" })}
        {field("lastName", { autoComplete: "family-name" })}
        {field("firstName2")}
        {field("lastName2")}
        {field("email", { type: "email", autoComplete: "email" })}
        {field("phone", { type: "tel", autoComplete: "tel" })}
      </div>
      <div className="actions">
        <button name="intent" value="details" disabled={busy}>
          Save
        </button>
        <Link to="." className="button secondary">
          Cancel
        </Link>
      </div>
    </Form>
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
