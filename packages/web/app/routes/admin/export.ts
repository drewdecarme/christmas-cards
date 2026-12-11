import {
  addresses,
  asc,
  eq,
  households,
  sendDecisions
} from "@christmas-cards/db";

import type { Route } from "./+types/export";

import { currentYear, mailingAddress } from "~/lib/address";
import { dbContext } from "~/lib/context";
import { willSend } from "~/lib/send-list";

/**
 * One row per Active household on this year's card list with a mailing
 * address, for printing labels.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const db = context.get(dbContext);
  const year = currentYear();
  const all = await db.query.households.findMany({
    where: eq(households.status, "Active"),
    orderBy: asc(households.cardName),
    with: {
      addresses: { where: eq(addresses.isCurrent, true) },
      sendDecisions: { where: eq(sendDecisions.year, year) }
    }
  });
  const rows = all.filter((h) =>
    willSend(h.status, h.sendDecisions[0]?.decision)
  );
  const cell = (v: string | null | undefined) => {
    const s = v ?? "";
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const lines = [
    [
      "household_id",
      "card_name",
      "address_line_1",
      "address_line_2",
      "city",
      "state",
      "zip"
    ]
  ];
  for (const h of rows) {
    const a = mailingAddress(h.addresses);
    if (!a) continue;
    lines.push([
      h.id,
      h.cardName,
      a.line1,
      a.line2 ?? "",
      a.city,
      a.state,
      a.zip
    ]);
  }
  const csv =
    "﻿" + lines.map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n";
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="holiday-card-labels-${year}.csv"`,
      "Cache-Control": "no-store"
    }
  });
}
