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

import type { VerifiedAddress } from "./smarty.server";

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
    .values({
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
    })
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

/** Pull a street address out of a submitted form. */
export function addressFromForm(form: FormData) {
  const get = (k: string) => String(form.get(k) ?? "").trim();
  return {
    line1: get("line1"),
    line2: get("line2"),
    city: get("city"),
    state: get("state"),
    zip: get("zip")
  };
}

export function missingAddressFields(a: ReturnType<typeof addressFromForm>) {
  return !a.line1 || !a.city || !a.state || !a.zip;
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
