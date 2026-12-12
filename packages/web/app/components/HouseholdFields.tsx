import { householdStatuses } from "@christmas-cards/db";

import { Section } from "~/components/admin";
import type { FormErrors, HouseholdValues } from "~/lib/household-form";

/**
 * The Names, Contact and Status sections, shared by the household page and
 * the new-household form. `actions` goes at the end of the last section.
 */
export function HouseholdFields({
  defaults,
  errors = {},
  actions
}: {
  defaults?: Partial<HouseholdValues>;
  errors?: FormErrors;
  actions?: React.ReactNode;
}) {
  const text = (
    name: keyof HouseholdValues,
    label: string,
    {
      wide,
      ...props
    }: { wide?: boolean; type?: string; required?: boolean } = {}
  ) => (
    <label className={wide ? "span-2" : undefined}>
      {label}
      <input
        {...props}
        name={name}
        defaultValue={defaults?.[name] ?? ""}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `${name}-error` : undefined}
      />
      {errors[name] && (
        <span id={`${name}-error`} className="error small">
          {errors[name]}
        </span>
      )}
    </label>
  );

  return (
    <>
      <Section
        title="Names"
        description="How the card is addressed. NCOA matches on first and last names, so fill in last names."
      >
        <div className="grid">
          {text("cardName", "Card name", { required: true, wide: true })}
          {text("firstName", "First name")}
          {text("lastName", "Last name")}
          {text("firstName2", "Second first name")}
          {text("lastName2", "Second last name")}
        </div>
      </Section>

      <Section
        title="Contact"
        description="Where the yearly confirm email goes. Households can add these when they confirm."
      >
        <div className="grid">
          {text("email", "Email", { type: "email" })}
          {text("phone", "Phone", { type: "tel" })}
          {text("contactOf", "Contact of")}
          {text("relationship", "Relationship")}
        </div>
      </Section>

      <Section
        title="Status and notes"
        description="Only Active households on this year's card list are exported for labels and emailed."
      >
        <div className="grid">
          <label>
            Status
            <select
              name="status"
              defaultValue={defaults?.status ?? "Active"}
              aria-invalid={errors.status ? true : undefined}
            >
              {householdStatuses.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            {errors.status && (
              <span className="error small">{errors.status}</span>
            )}
          </label>
          <label className="span-2">
            Notes
            <textarea
              name="notes"
              rows={3}
              defaultValue={defaults?.notes ?? ""}
            />
          </label>
        </div>
        {actions && <div className="section-actions">{actions}</div>}
      </Section>
    </>
  );
}
