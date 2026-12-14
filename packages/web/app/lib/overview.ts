// This year's numbers for the admin overview. Pure, so it's unit tested.
import type {
  ConfirmationResponse,
  HouseholdDetailField,
  HouseholdStatus,
  SendDecision
} from "@christmas-cards/db";

import {
  addressFlags,
  mailingAddress,
  type FlaggableAddress
} from "./address.ts";
import { isLockedOff, willSend } from "./send-list.ts";

export type OverviewHousehold = {
  id: string;
  cardName: string;
  status: HouseholdStatus;
  email: string | null;
  /** Current addresses. */
  addresses: FlaggableAddress[];
  decision: SendDecision | null;
  request: {
    sentAt: Date | null;
    remindedAt: Date | null;
    respondedAt: Date | null;
    response: ConfirmationResponse | null;
    changedFields: HouseholdDetailField[] | null;
  } | null;
  mailedThisYear: boolean;
};

export function summarize(all: OverviewHousehold[]) {
  const onList = all.filter((h) => willSend(h.status, h.decision));
  const count = (
    list: OverviewHousehold[],
    f: (h: OverviewHousehold) => unknown
  ) => list.filter(f).length;
  const answered = (h: OverviewHousehold) => Boolean(h.request?.respondedAt);

  return {
    total: all.length,
    list: {
      onList: onList.length,
      skipped: count(
        all,
        (h) => !isLockedOff(h.status) && h.decision === "Skip"
      ),
      notReviewed: count(all, (h) => !isLockedOff(h.status) && !h.decision),
      lockedOff: count(all, (h) => isLockedOff(h.status))
    },
    // Replies are counted across everyone, so opt-outs (now off the list) show.
    replies: {
      notAsked: count(
        onList,
        (h) => h.email && !h.request?.sentAt && !answered(h)
      ),
      waiting: count(onList, (h) => h.request?.sentAt && !answered(h)),
      reminded: count(onList, (h) => h.request?.remindedAt && !answered(h)),
      noEmail: count(onList, (h) => !h.email),
      confirmed: count(all, (h) => h.request?.response === "Confirmed"),
      updated: count(all, (h) => h.request?.response === "Updated"),
      optedOut: count(all, (h) => h.request?.response === "OptedOut"),
      asked: count(all, (h) => h.request?.sentAt)
    },
    addresses: {
      ready: count(
        onList,
        (h) => h.status === "Active" && mailingAddress(h.addresses)
      ),
      missing: count(onList, (h) => !mailingAddress(h.addresses)),
      flagged: count(onList, (h) =>
        h.addresses.some((a) => addressFlags(a).length)
      )
    },
    mailed: count(all, (h) => h.mailedThisYear),
    recent: all
      .filter((h) => h.request?.respondedAt || h.request?.changedFields?.length)
      .map((h) => ({
        id: h.id,
        cardName: h.cardName,
        response: h.request!.response,
        changedFields: h.request!.changedFields ?? [],
        respondedAt: h.request!.respondedAt
      }))
      .sort(
        (a, b) =>
          (b.respondedAt?.getTime() ?? 0) - (a.respondedAt?.getTime() ?? 0)
      )
      .slice(0, 12)
  };
}

export type Overview = ReturnType<typeof summarize>;
