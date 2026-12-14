import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  addressEntered,
  addressFromForm,
  detailsFromForm,
  homeTypeFromForm,
  householdFromForm,
  missingAddressFields
} from "./household-form.ts";

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe("householdFromForm", () => {
  test("trims values and turns blanks into null", () => {
    const { values, errors } = householdFromForm(
      form({
        cardName: "  The Smiths ",
        firstName: " Pat ",
        lastName: "Smith",
        firstName2: "   ",
        email: " pat@example.com ",
        contactOf: "Drew",
        status: "Active",
        notes: ""
      })
    );
    assert.deepEqual(errors, {});
    assert.deepEqual(values, {
      cardName: "The Smiths",
      contactOf: "Drew",
      relationship: null,
      firstName: "Pat",
      lastName: "Smith",
      firstName2: null,
      lastName2: null,
      email: "pat@example.com",
      phone: null,
      status: "Active",
      notes: null
    });
  });

  test("requires a card name", () => {
    const { errors } = householdFromForm(form({ cardName: "  " }));
    assert.equal(errors.cardName, "Card name is required.");
  });

  test("defaults a missing status to Active", () => {
    const { values, errors } = householdFromForm(form({ cardName: "A" }));
    assert.equal(values.status, "Active");
    assert.deepEqual(errors, {});
  });

  test("keeps any known status", () => {
    for (const status of ["NeedsAddress", "DoNotSend", "Moved"]) {
      const { values, errors } = householdFromForm(
        form({ cardName: "A", status })
      );
      assert.equal(values.status, status);
      assert.equal(errors.status, undefined);
    }
  });

  test("rejects an unknown status", () => {
    const { errors } = householdFromForm(
      form({ cardName: "A", status: "Deleted" })
    );
    assert.equal(errors.status, "Unknown status.");
  });

  test("rejects an email without an @ and a domain", () => {
    for (const email of ["pat", "pat@", "pat@example", "pat @example.com"]) {
      const { errors } = householdFromForm(form({ cardName: "A", email }));
      assert.ok(errors.email, `${email} should be rejected`);
    }
  });

  test("allows a blank email", () => {
    const { values, errors } = householdFromForm(
      form({ cardName: "A", email: "" })
    );
    assert.equal(values.email, null);
    assert.equal(errors.email, undefined);
  });
});

describe("addresses", () => {
  const full = {
    line1: "1 Main St",
    line2: "",
    city: "Dover",
    state: "DE",
    zip: "19901"
  };

  test("addressFromForm trims every field", () => {
    assert.deepEqual(
      addressFromForm(form({ ...full, line1: " 1 Main St ", line2: " Apt 2" })),
      { ...full, line2: "Apt 2" }
    );
  });

  test("addressEntered is false only when every field is blank", () => {
    assert.equal(addressEntered(addressFromForm(form({}))), false);
    assert.equal(addressEntered(addressFromForm(form({ city: "  " }))), false);
    assert.equal(addressEntered(addressFromForm(form({ zip: "19901" }))), true);
  });

  test("missingAddressFields needs street, city, state and ZIP, not line 2", () => {
    assert.equal(missingAddressFields(full), false);
    for (const k of ["line1", "city", "state", "zip"] as const) {
      assert.equal(missingAddressFields({ ...full, [k]: "" }), true, k);
    }
  });

  test("homeTypeFromForm is Home unless Vacation is chosen", () => {
    assert.equal(homeTypeFromForm(form({})), "Home");
    assert.equal(homeTypeFromForm(form({ homeType: "Other" })), "Home");
    assert.equal(homeTypeFromForm(form({ homeType: "Vacation" })), "Vacation");
  });
});

describe("detailsFromForm", () => {
  test("keeps only the household's own details, blanks as null", () => {
    const { values, errors } = detailsFromForm(
      form({
        cardName: " Pat & Sam Smith ",
        firstName: "Pat",
        lastName: "Smith",
        firstName2: "",
        email: "",
        phone: " 302-555-0100 ",
        status: "Active",
        notes: "sneaky"
      })
    );
    assert.deepEqual(errors, {});
    assert.deepEqual(values, {
      cardName: "Pat & Sam Smith",
      firstName: "Pat",
      lastName: "Smith",
      firstName2: null,
      lastName2: null,
      email: null,
      phone: "302-555-0100"
    });
  });

  test("needs a card name and a valid email", () => {
    const { errors } = detailsFromForm(form({ cardName: " ", email: "nope" }));
    assert.ok(errors.cardName);
    assert.ok(errors.email);
  });
});
