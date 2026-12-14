import type { Route } from "./+types/export";

import { currentYear } from "~/lib/address";
import { dbContext } from "~/lib/context";
import { mailingList } from "~/lib/mailing-list.server";

/**
 * One row per Active household on this year's card list with a mailing
 * address, for printing labels.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const year = currentYear();
  const rows = await mailingList(context.get(dbContext), year);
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
    ],
    ...rows.map(({ id, cardName, address: a }) => [
      id,
      cardName,
      a.line1,
      a.line2 ?? "",
      a.city,
      a.state,
      a.zip
    ])
  ];
  const csv =
    "\uFEFF" + lines.map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n";
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="holiday-card-labels-${year}.csv"`,
      "Cache-Control": "no-store"
    }
  });
}
