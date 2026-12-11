import { sendDecisionValues, type SendDecision } from "@christmas-cards/db";
import { data } from "react-router";

import type { Route } from "./+types/send-decisions";

import { currentYear } from "~/lib/address";
import { dbContext } from "~/lib/context";
import { setSendDecisions } from "~/lib/households.server";

/**
 * Put households on or off this year's card list. The table's checkboxes post
 * here with one or more `id` fields and a `decision` of Send or Skip.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const decision = String(form.get("decision")) as SendDecision;
  if (!sendDecisionValues.includes(decision)) {
    throw data("Bad decision", { status: 400 });
  }
  const ids = form.getAll("id").map(String).filter(Boolean);
  if (ids.length === 0) throw data("No households", { status: 400 });
  await setSendDecisions(context.get(dbContext), ids, currentYear(), decision);
  return { ok: true };
}
