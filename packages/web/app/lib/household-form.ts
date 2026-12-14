// Reading household and address forms. No database or network here, so
// these run anywhere (and in plain `node --test`).
import {
  householdStatuses,
  type HomeType,
  type HouseholdStatus
} from "@christmas-cards/db";

export type HouseholdValues = {
  cardName: string;
  contactOf: string | null;
  relationship: string | null;
  firstName: string | null;
  lastName: string | null;
  firstName2: string | null;
  lastName2: string | null;
  email: string | null;
  phone: string | null;
  status: HouseholdStatus;
  notes: string | null;
};

/** Messages by field name, plus "address" for the address as a whole. */
export type FormErrors = Partial<
  Record<keyof HouseholdValues | "address", string>
>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const reader = (form: FormData) => (k: string) =>
  String(form.get(k) ?? "").trim();

/**
 * The household's own fields from a submitted form: trimmed, with blanks
 * as null. A missing status means Active.
 */
export function householdFromForm(form: FormData): {
  values: HouseholdValues;
  errors: FormErrors;
} {
  const get = reader(form);
  const optional = (k: string) => get(k) || null;
  const status = (get("status") || "Active") as HouseholdStatus;
  const values: HouseholdValues = {
    cardName: get("cardName"),
    contactOf: optional("contactOf"),
    relationship: optional("relationship"),
    firstName: optional("firstName"),
    lastName: optional("lastName"),
    firstName2: optional("firstName2"),
    lastName2: optional("lastName2"),
    email: optional("email"),
    phone: optional("phone"),
    status,
    notes: optional("notes")
  };

  const errors: FormErrors = {};
  if (!values.cardName) errors.cardName = "Card name is required.";
  if (!householdStatuses.includes(status)) errors.status = "Unknown status.";
  if (values.email && !EMAIL.test(values.email)) {
    errors.email = "That doesn't look like an email address.";
  }
  return { values, errors };
}

/** The names and contact details a household can change from its link. */
export type HouseholdDetails = Pick<
  HouseholdValues,
  | "cardName"
  | "firstName"
  | "lastName"
  | "firstName2"
  | "lastName2"
  | "email"
  | "phone"
>;

/** How the admin pages name each detail field, mid-sentence. */
export const DETAIL_FIELD_NAMES: Record<keyof HouseholdDetails, string> = {
  cardName: "card name",
  firstName: "first name",
  lastName: "last name",
  firstName2: "partner's first name",
  lastName2: "partner's last name",
  email: "email",
  phone: "phone"
};

/** A household's own edit of its details: trimmed, blanks as null. */
export function detailsFromForm(form: FormData): {
  values: HouseholdDetails;
  errors: Partial<Record<keyof HouseholdDetails, string>>;
} {
  const get = reader(form);
  const optional = (k: string) => get(k) || null;
  const values: HouseholdDetails = {
    cardName: get("cardName"),
    firstName: optional("firstName"),
    lastName: optional("lastName"),
    firstName2: optional("firstName2"),
    lastName2: optional("lastName2"),
    email: optional("email"),
    phone: optional("phone")
  };
  const errors: Partial<Record<keyof HouseholdDetails, string>> = {};
  if (!values.cardName) {
    errors.cardName = "Please tell us how to address your card.";
  }
  if (values.email && !EMAIL.test(values.email)) {
    errors.email = "That doesn't look like an email address.";
  }
  return { values, errors };
}

/** Pull a street address out of a submitted form. */
export function addressFromForm(form: FormData) {
  const get = reader(form);
  return {
    line1: get("line1"),
    line2: get("line2"),
    city: get("city"),
    state: get("state"),
    zip: get("zip")
  };
}

export type EnteredAddress = ReturnType<typeof addressFromForm>;

export function missingAddressFields(a: EnteredAddress) {
  return !a.line1 || !a.city || !a.state || !a.zip;
}

/** Whether any address field was filled in. */
export function addressEntered(a: EnteredAddress) {
  return Object.values(a).some(Boolean);
}

/** Home unless the form says Vacation. */
export function homeTypeFromForm(form: FormData): HomeType {
  return reader(form)("homeType") === "Vacation" ? "Vacation" : "Home";
}
