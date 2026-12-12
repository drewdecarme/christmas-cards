// What to save after USPS (Smarty) has looked at an address an admin typed.
// Pure, so it can be unit-tested without Smarty.
import type { EnteredAddress } from "./household-form";
import type { VerifiedAddress, VerifyResult } from "./smarty.server";

export type AddressDecision =
  /** Save this address; `note` says why USPS couldn't fully confirm it. */
  | { address: VerifiedAddress; note: string | null }
  /** Don't save: tell the admin what to fix. */
  | { error: string };

export function decideAddress(
  result: VerifyResult,
  entered: EnteredAddress,
  force: boolean
): AddressDecision {
  if (result.status === "verified") {
    return { address: result.address, note: null };
  }
  if (result.status === "unverified") {
    return { address: result.address, note: result.message };
  }
  if (!force) {
    return { error: `${result.message} Tick "save anyway" to keep it.` };
  }
  return {
    address:
      result.status === "needs_unit"
        ? // USPS found the building, so keep its standardized form.
          result.address
        : {
            ...entered,
            state: entered.state.toUpperCase(),
            line2: entered.line2 || null,
            verification: "No Match",
            dpvMatchCode: "N",
            vacant: false,
            noStat: false
          },
    note: "Saved with USPS warnings."
  };
}
