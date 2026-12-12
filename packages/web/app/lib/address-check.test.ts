import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { decideAddress } from "./address-check.ts";
import type { VerifiedAddress } from "./smarty.server.ts";

const entered = {
  line1: "1 Main St",
  line2: "",
  city: "Dover",
  state: "de",
  zip: "19901"
};

const usps: VerifiedAddress = {
  line1: "1 MAIN ST",
  line2: null,
  city: "DOVER",
  state: "DE",
  zip: "19901-0001",
  verification: "Match-Mailable",
  dpvMatchCode: "Y",
  vacant: false,
  noStat: false
};

describe("decideAddress", () => {
  test("a verified address is saved as USPS has it, with no note", () => {
    for (const force of [false, true]) {
      assert.deepEqual(
        decideAddress({ status: "verified", address: usps }, entered, force),
        { address: usps, note: null }
      );
    }
  });

  test("an unchecked address (Smarty down or not set up) is saved with its reason", () => {
    const asEntered = { ...usps, verification: "Unverified" };
    assert.deepEqual(
      decideAddress(
        {
          status: "unverified",
          address: asEntered,
          message: "We couldn't check this address right now."
        },
        entered,
        false
      ),
      {
        address: asEntered,
        note: "We couldn't check this address right now."
      }
    );
  });

  test("a missing unit is refused unless forced", () => {
    const result = {
      status: "needs_unit",
      address: { ...usps, dpvMatchCode: "D" },
      message: "This building has several units."
    } as const;
    assert.deepEqual(decideAddress(result, entered, false), {
      error: 'This building has several units. Tick "save anyway" to keep it.'
    });
    // Forced, it keeps USPS's standardized building address.
    assert.deepEqual(decideAddress(result, entered, true), {
      address: result.address,
      note: "Saved with USPS warnings."
    });
  });

  test("an address USPS can't find is refused unless forced", () => {
    const result = { status: "no_match", message: "Not found." } as const;
    assert.deepEqual(decideAddress(result, entered, false), {
      error: 'Not found. Tick "save anyway" to keep it.'
    });
  });

  test("forced, an address USPS can't find is saved as typed and flagged", () => {
    const result = { status: "no_match", message: "Not found." } as const;
    assert.deepEqual(decideAddress(result, entered, true), {
      address: {
        line1: "1 Main St",
        line2: null,
        city: "Dover",
        state: "DE",
        zip: "19901",
        verification: "No Match",
        dpvMatchCode: "N",
        vacant: false,
        noStat: false
      },
      note: "Saved with USPS warnings."
    });
  });
});
