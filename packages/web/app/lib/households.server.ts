import {
  addresses,
  and,
  confirmationRequests,
  eq,
  households,
  ne,
  sendDecisions,
  type AddressSource,
  type ConfirmationResponse,
  type Db,
  type HomeType,
  type SendDecision
} from "@christmas-cards/db";

import type { EnteredAddress, HouseholdValues } from "./household-form";
import { verifyAddress, type VerifiedAddress } from "./smarty.server";

/** A new random secret for a household's /confirm/:token link. */
export function newConfirmToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** The row for a new current address. */
function addressRow(
  householdId: string,
  address: VerifiedAddress,
  homeType: HomeType,
  source: AddressSource
) {
  return {
    householdId,
    line1: address.line1,
    line2: address.line2 || null,
    city: address.city,
    state: address.state,
    zip: address.zip,
    homeType,
    source,
    isCurrent: true,
    verification: address.verification,
    dpvMatchCode: address.dpvMatchCode,
    vacant: address.vacant,
    noStat: address.noStat,
    verifiedAt: address.verification === "Unverified" ? null : new Date()
  };
}

/**
 * Check an address an admin typed in with USPS (Smarty). Returns the address
 * to save, with a note when USPS couldn't fully confirm it, or an error when
 * it needs fixing and "save anyway" wasn't ticked.
 */
export async function checkAddress(
  env: Env,
  entered: EnteredAddress,
  force: boolean
): Promise<
  { address: VerifiedAddress; note: string | null } | { error: string }
> {
  const result = await verifyAddress(env, entered);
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
        ? result.address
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

/**
 * Add a household, with its first address if there is one, in one batch so
 * a failed address insert leaves no household behind. Returns its id.
 */
export async function createHousehold(
  db: Db,
  values: HouseholdValues,
  address?: { address: VerifiedAddress; homeType: HomeType }
) {
  const id = crypto.randomUUID();
  const insert = db
    .insert(households)
    .values({ ...values, id, confirmToken: newConfirmToken() });
  if (address) {
    await db.batch([
      insert,
      db
        .insert(addresses)
        .values(addressRow(id, address.address, address.homeType, "Admin"))
    ]);
  } else {
    await insert;
  }
  return id;
}

/**
 * Add a new current address and retire the household's previous current
 * address of the same type. Nothing is deleted, so history is kept.
 */
export async function replaceAddress(
  db: Db,
  householdId: string,
  address: VerifiedAddress,
  homeType: HomeType,
  source: AddressSource
) {
  const [created] = await db
    .insert(addresses)
    .values(addressRow(householdId, address, homeType, source))
    .returning();
  await db
    .update(addresses)
    .set({ isCurrent: false })
    .where(
      and(
        eq(addresses.householdId, householdId),
        eq(addresses.homeType, homeType),
        eq(addresses.isCurrent, true),
        ne(addresses.id, created.id)
      )
    );
  return created;
}

/** Create or update this year's confirmation request for a household. */
export async function upsertRequest(
  db: Db,
  householdId: string,
  year: number,
  values: Partial<{
    sentAt: Date;
    remindedAt: Date;
    respondedAt: Date;
    response: ConfirmationResponse;
  }>
) {
  await db
    .insert(confirmationRequests)
    .values({ householdId, year, ...values })
    .onConflictDoUpdate({
      target: [confirmationRequests.householdId, confirmationRequests.year],
      set: values
    });
}

/** Record that a household answered this year's confirmation request. */
export async function recordResponse(
  db: Db,
  householdId: string,
  year: number,
  response: ConfirmationResponse,
  contact: { email?: string; phone?: string }
) {
  await upsertRequest(db, householdId, year, {
    respondedAt: new Date(),
    response
  });
  const household = await db.query.households.findFirst({
    where: eq(households.id, householdId),
    columns: { status: true }
  });
  await db
    .update(households)
    .set({
      lastConfirmedYear: year,
      ...(contact.email ? { email: contact.email } : {}),
      ...(contact.phone ? { phone: contact.phone } : {}),
      ...(household?.status === "NeedsAddress" || household?.status === "Moved"
        ? { status: "Active" as const }
        : {})
    })
    .where(eq(households.id, householdId));
}

/**
 * Put households on or off a year's card list. Writes in chunks because D1
 * allows at most 100 bound parameters per statement (4 per row here).
 */
export async function setSendDecisions(
  db: Db,
  householdIds: string[],
  year: number,
  decision: SendDecision
) {
  const decidedAt = new Date();
  const statements = [];
  for (let i = 0; i < householdIds.length; i += 20) {
    statements.push(
      db
        .insert(sendDecisions)
        .values(
          householdIds
            .slice(i, i + 20)
            .map((householdId) => ({ householdId, year, decision, decidedAt }))
        )
        .onConflictDoUpdate({
          target: [sendDecisions.householdId, sendDecisions.year],
          set: { decision, decidedAt }
        })
    );
  }
  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);
}
