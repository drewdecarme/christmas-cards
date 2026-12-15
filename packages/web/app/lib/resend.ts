import type { HouseholdStatus } from "@christmas-cards/db";

/**
 * Rules for "Can't find your email?" on the home page, which emails a
 * household its confirm link again. The page answers the same way whatever
 * happens, so these decide only whether an email really goes out.
 */

const MINUTE = 60 * 1000;
/** No resend within this long of any email to the same address. */
export const RESEND_GAP_MS = 10 * MINUTE;
/** At most this many emails (of any kind) to one address a day. */
export const RESEND_DAILY_LIMIT = 3;
const DAY = 24 * 60 * MINUTE;

/** The address as typed, trimmed and lowercased, or null if it isn't one. */
export function normalizeEmail(input: unknown): string | null {
  const email = String(input ?? "")
    .trim()
    .toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return null;
  }
  return email;
}

export type ResendCandidate = {
  status: HouseholdStatus;
  /** The household opted out from its own link this year. */
  optedOutThisYear: boolean;
};

export type ResendDecision =
  | { send: true }
  | { send: false; reason: "not-on-list" | "too-soon" | "daily-limit" };

/**
 * Whether to email this household its link now. Households on the list get
 * it, and so does one that opted itself out (its link lets it opt back in);
 * one we marked Do Not Send or Moved doesn't. `recentSends` are when emails
 * went to the address in the last day.
 */
export function canResend(
  h: ResendCandidate,
  recentSends: Date[],
  now: Date = new Date()
): ResendDecision {
  const onList =
    h.status === "Active" ||
    h.status === "NeedsAddress" ||
    (h.status === "DoNotSend" && h.optedOutThisYear);
  if (!onList) return { send: false, reason: "not-on-list" };

  const t = now.getTime();
  const lastDay = recentSends.filter((d) => t - d.getTime() < DAY);
  if (lastDay.some((d) => t - d.getTime() < RESEND_GAP_MS)) {
    return { send: false, reason: "too-soon" };
  }
  if (lastDay.length >= RESEND_DAILY_LIMIT) {
    return { send: false, reason: "daily-limit" };
  }
  return { send: true };
}

/** Where this year's cards are, for the line on the home page. */
export type Season = "soon" | "asking" | "mailed";

export function season({
  askedThisYear,
  mailedThisYear
}: {
  askedThisYear: boolean;
  mailedThisYear: boolean;
}): Season {
  if (mailedThisYear) return "mailed";
  if (askedThisYear) return "asking";
  return "soon";
}
