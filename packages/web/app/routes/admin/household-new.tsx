import {
  data,
  Form,
  Link,
  redirect,
  useLocation,
  useNavigation
} from "react-router";

import type { Route } from "./+types/household-new";

import { AddressFields } from "~/components/AddressFields";
import { Section } from "~/components/admin";
import { HouseholdFields } from "~/components/HouseholdFields";
import { cloudflareContext, dbContext } from "~/lib/context";
import { setFlash } from "~/lib/flash.server";
import {
  addressEntered,
  addressFromForm,
  homeTypeFromForm,
  householdFromForm,
  missingAddressFields
} from "~/lib/household-form";
import { checkAddress, createHousehold } from "~/lib/households.server";

export const meta: Route.MetaFunction = () => [{ title: "New household" }];

export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cloudflareContext);
  const db = context.get(dbContext);
  const form = await request.formData();
  const { values, errors } = householdFromForm(form);

  // The address is optional, but if any of it is filled in it must be whole.
  const entered = addressFromForm(form);
  const withAddress = addressEntered(entered);
  if (withAddress && missingAddressFields(entered)) {
    errors.address = "Street, city, state and ZIP are required.";
  }
  if (Object.keys(errors).length) return data({ errors }, { status: 400 });

  let address;
  let note: string | null = null;
  if (withAddress) {
    const checked = await checkAddress(
      env,
      entered,
      form.get("force") === "on"
    );
    if ("error" in checked) {
      return data({ errors: { address: checked.error } }, { status: 400 });
    }
    address = { address: checked.address, homeType: homeTypeFromForm(form) };
    note = checked.note;
  }

  const id = await createHousehold(db, values, address);
  // Open the new household, keeping the list's filter and search.
  throw redirect(`/admin/households/${id}${new URL(request.url).search}`, {
    headers: await setFlash(
      note ? `Household added. ${note}` : "Household added."
    )
  });
}

export default function NewHousehold({ actionData }: Route.ComponentProps) {
  const { search } = useLocation();
  const busy = useNavigation().state !== "idle";
  const errors = actionData?.errors ?? {};

  return (
    <article className="detail">
      <header className="detail-header">
        <div className="detail-title">
          <h1>New household</h1>
          <p className="muted small">
            Active households go on this year's card list.
          </p>
        </div>
        <Link
          to={`/admin${search}`}
          className="icon-button"
          aria-label="Close"
          preventScrollReset
        >
          ✕
        </Link>
      </header>

      <Form method="post">
        <HouseholdFields errors={errors} />

        <Section
          title="Mailing address"
          description="Optional. Checked with USPS through Smarty. Without one, set the status to NeedsAddress."
        >
          {errors.address && <p className="error">{errors.address}</p>}
          <div className="stack">
            <AddressFields optional />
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
          </div>
          <div className="section-actions">
            <button disabled={busy}>Add household</button>
          </div>
        </Section>
      </Form>
    </article>
  );
}
