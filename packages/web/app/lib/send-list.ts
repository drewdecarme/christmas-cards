import type { HouseholdStatus, SendDecision } from "@christmas-cards/db";

/** Statuses that keep a household off every year's list, whatever was ticked. */
export const isLockedOff = (status: HouseholdStatus) =>
  status === "DoNotSend" || status === "Moved";

/**
 * Whether a household is on a year's card list. Status wins; otherwise the
 * year's decision; with no decision, everyone is included.
 */
export function willSend(
  status: HouseholdStatus,
  decision: SendDecision | null | undefined
) {
  if (isLockedOff(status)) return false;
  return decision ? decision === "Send" : true;
}
