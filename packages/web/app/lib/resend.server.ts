import {
  addresses,
  and,
  cardsSent,
  confirmationRequests,
  eq,
  gt,
  households,
  isNotNull,
  outbox,
  sql,
  type Db
} from "@christmas-cards/db";

import { currentYear, mailingAddress } from "./address";
import { sendConfirmEmail } from "./email.server";
import { canResend, type Season, season } from "./resend";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Email every household on file under `email` (already normalized) its
 * confirm link again, as the rules in ./resend allow. Sent to the address on
 * file, through sendConfirmEmail like every other email. Returns how many
 * went out, for logs only: the page never says.
 */
export async function resendLinks(
  env: Env,
  db: Db,
  origin: string,
  email: string
): Promise<number> {
  const year = currentYear();
  const matches = await db.query.households.findMany({
    where: sql`lower(${households.email}) = ${email}`,
    columns: {
      id: true,
      cardName: true,
      email: true,
      status: true,
      confirmToken: true
    },
    with: {
      addresses: { where: eq(addresses.isCurrent, true) },
      requests: {
        where: eq(confirmationRequests.year, year),
        columns: { response: true }
      }
    }
  });

  let sent = 0;
  for (const h of matches) {
    const recent = await db.query.outbox.findMany({
      where: and(
        eq(outbox.to, h.email!),
        gt(outbox.createdAt, new Date(Date.now() - DAY))
      ),
      columns: { createdAt: true }
    });
    const decision = canResend(
      {
        status: h.status,
        optedOutThisYear: h.requests[0]?.response === "OptedOut"
      },
      recent.map((r) => r.createdAt)
    );
    if (!decision.send) {
      console.log(`resend skipped for ${h.id}: ${decision.reason}`);
      continue;
    }
    const outcome = await sendConfirmEmail(
      env,
      db,
      origin,
      {
        householdId: h.id,
        cardName: h.cardName,
        email: h.email!,
        confirmToken: h.confirmToken,
        address: mailingAddress(h.addresses)
      },
      "request"
    );
    if (outcome.ok) sent++;
    else console.error(`resend failed for ${h.id}: ${outcome.error}`);
  }
  return sent;
}

/** Where this year's cards are, from what the admin has recorded. */
export async function currentSeason(db: Db): Promise<Season> {
  const year = currentYear();
  const [asked, mailed] = await Promise.all([
    db.query.confirmationRequests.findFirst({
      where: and(
        eq(confirmationRequests.year, year),
        isNotNull(confirmationRequests.sentAt)
      ),
      columns: { id: true }
    }),
    db.query.cardsSent.findFirst({
      where: eq(cardsSent.year, year),
      columns: { year: true }
    })
  ]);
  return season({
    askedThisYear: Boolean(asked),
    mailedThisYear: Boolean(mailed)
  });
}
