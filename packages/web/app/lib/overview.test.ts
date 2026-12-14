import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { summarize, type OverviewHousehold } from "./overview.ts";

const address = {
  line1: "1 MAIN ST",
  city: "DOVER",
  state: "DE",
  zip: "19901",
  homeType: "Home" as const,
  verification: "Match-Mailable",
  dpvMatchCode: "Y",
  vacant: false,
  noStat: false
};

let n = 0;
const household = (o: Partial<OverviewHousehold> = {}): OverviewHousehold => ({
  id: String(++n),
  cardName: `H${n}`,
  status: "Active",
  email: "a@example.test",
  addresses: [address],
  decision: null,
  request: null,
  mailedThisYear: false,
  ...o
});
const request = (o: Partial<NonNullable<OverviewHousehold["request"]>>) => ({
  sentAt: null,
  remindedAt: null,
  respondedAt: null,
  response: null,
  changedFields: null,
  ...o
});

describe("summarize", () => {
  test("counts the card list", () => {
    const s = summarize([
      household(),
      household({ decision: "Send" }),
      household({ decision: "Skip" }),
      household({ status: "DoNotSend", decision: "Send" }),
      household({ status: "Moved" })
    ]);
    assert.deepEqual(s.list, {
      onList: 2,
      skipped: 1,
      notReviewed: 1,
      lockedOff: 2
    });
  });

  test("counts replies, including opt-outs that left the list", () => {
    const day = (d: number) => new Date(2026, 11, d);
    const s = summarize([
      household(),
      household({ email: null }),
      household({ request: request({ sentAt: day(1) }) }),
      household({
        request: request({ sentAt: day(1), remindedAt: day(5) })
      }),
      household({
        request: request({
          sentAt: day(1),
          respondedAt: day(2),
          response: "Confirmed"
        })
      }),
      household({
        status: "DoNotSend",
        request: request({
          sentAt: day(1),
          respondedAt: day(3),
          response: "OptedOut"
        })
      })
    ]);
    assert.deepEqual(s.replies, {
      notAsked: 1,
      waiting: 2,
      reminded: 1,
      noEmail: 1,
      confirmed: 1,
      updated: 0,
      optedOut: 1,
      asked: 4
    });
    assert.deepEqual(
      s.recent.map((r) => r.response),
      ["OptedOut", "Confirmed"]
    );
  });

  test("counts label-ready, missing and flagged addresses on the list", () => {
    const s = summarize([
      household(),
      household({ addresses: [{ ...address, vacant: true }] }),
      household({ status: "NeedsAddress", addresses: [] }),
      household({ decision: "Skip", addresses: [] })
    ]);
    assert.deepEqual(s.addresses, { ready: 2, missing: 1, flagged: 1 });
  });

  test("lists detail changes even without an answer", () => {
    const s = summarize([
      household({ request: request({ changedFields: ["email"] }) })
    ]);
    assert.deepEqual(s.recent[0]?.changedFields, ["email"]);
  });
});
