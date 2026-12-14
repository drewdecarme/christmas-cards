import {
  addresses,
  asc,
  eq,
  households,
  sendDecisions,
  type Db
} from "@christmas-cards/db";

import { mailingAddress } from "./address";
import { willSend } from "./send-list";

/**
 * Who gets a card this year and where it goes: every Active household on the
 * year's list that has a mailing address, sorted by card name. Feeds both the
 * labels CSV and the printable label sheets.
 */
export async function mailingList(db: Db, year: number) {
  const all = await db.query.households.findMany({
    where: eq(households.status, "Active"),
    orderBy: asc(households.cardName),
    with: {
      addresses: { where: eq(addresses.isCurrent, true) },
      sendDecisions: { where: eq(sendDecisions.year, year) }
    }
  });
  return all.flatMap((h) => {
    if (!willSend(h.status, h.sendDecisions[0]?.decision)) return [];
    const address = mailingAddress(h.addresses);
    return address ? [{ id: h.id, cardName: h.cardName, address }] : [];
  });
}
