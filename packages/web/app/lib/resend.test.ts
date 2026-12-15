import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  canResend,
  normalizeEmail,
  RESEND_DAILY_LIMIT,
  season
} from "./resend.ts";

const now = new Date("2026-12-14T12:00:00Z");
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60 * 1000);
const active = { status: "Active" as const, optedOutThisYear: false };

describe("normalizeEmail", () => {
  test("trims and lowercases", () => {
    assert.equal(normalizeEmail("  Ann@Example.TEST "), "ann@example.test");
  });

  test("rejects what isn't an address", () => {
    for (const bad of ["", "ann", "ann@", "@example.test", "a b@c.d", null]) {
      assert.equal(normalizeEmail(bad), null, String(bad));
    }
    assert.equal(normalizeEmail(`${"a".repeat(250)}@b.cd`), null);
  });
});

describe("canResend", () => {
  test("sends to a household on the list with no recent email", () => {
    assert.deepEqual(canResend(active, [], now), { send: true });
    assert.deepEqual(
      canResend({ status: "NeedsAddress", optedOutThisYear: false }, [], now),
      { send: true }
    );
  });

  test("a household that opted itself out still gets its link", () => {
    assert.deepEqual(
      canResend({ status: "DoNotSend", optedOutThisYear: true }, [], now),
      { send: true }
    );
  });

  test("not to households we took off the list", () => {
    for (const status of ["DoNotSend", "Moved"] as const) {
      assert.deepEqual(
        canResend({ status, optedOutThisYear: false }, [], now),
        { send: false, reason: "not-on-list" },
        status
      );
    }
  });

  test("waits ten minutes after any email to the address", () => {
    assert.deepEqual(canResend(active, [minutesAgo(9)], now), {
      send: false,
      reason: "too-soon"
    });
    assert.deepEqual(canResend(active, [minutesAgo(11)], now), { send: true });
  });

  test("sends at most a few a day", () => {
    const sends = Array.from({ length: RESEND_DAILY_LIMIT }, (_, i) =>
      minutesAgo(60 * (i + 1))
    );
    assert.deepEqual(canResend(active, sends, now), {
      send: false,
      reason: "daily-limit"
    });
    assert.deepEqual(
      canResend(active, [...sends.slice(1), minutesAgo(25 * 60)], now),
      {
        send: true
      }
    );
  });
});

describe("season", () => {
  test("mailed wins over asking", () => {
    assert.equal(
      season({ askedThisYear: false, mailedThisYear: false }),
      "soon"
    );
    assert.equal(
      season({ askedThisYear: true, mailedThisYear: false }),
      "asking"
    );
    assert.equal(
      season({ askedThisYear: true, mailedThisYear: true }),
      "mailed"
    );
  });
});
