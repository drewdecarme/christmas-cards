import {
  addresses,
  cardsSent,
  confirmationRequests,
  households,
  outbox,
  sendDecisions,
  type Db,
  type HouseholdStatus,
  type NewAddress
} from "@christmas-cards/db";

/**
 * The known households every test starts from. Tests refer to them through
 * `H` (below), so names, ids and emails are defined only here.
 *
 * Each has a short code ("T001") that names its email (t001@example.test);
 * its id is a fixed UUID made from the code, and its confirm token is
 * "<id>-token".
 */
type Address = Pick<NewAddress, "line1" | "city" | "state" | "zip"> &
  Partial<Pick<NewAddress, "verification" | "vacant">>;
type Fixture = {
  code: string;
  name: string;
  lastName: string | null;
  /** Default: Active. */
  status?: HouseholdStatus;
  /** Default: "<code>@example.test". */
  email?: null;
  contactOf?: string;
  home?: Address;
  vacation?: Address;
  /** Emailed this year a week ago. */
  asked?: boolean;
  /** Answered this year's email. */
  confirmed?: boolean;
};

const dover = { city: "DOVER", state: "DE", zip: "19901-0001" };

const FIXTURES = {
  testers: {
    code: "T001",
    name: "The Testers",
    lastName: "Tester",
    contactOf: "Drew",
    home: {
      line1: "10 MAIN ST",
      city: "WILMINGTON",
      state: "DE",
      zip: "19808-0001"
    }
  },
  updater: {
    code: "T002",
    name: "Alex Updater",
    lastName: "Updater",
    contactOf: "Heather",
    home: {
      line1: "22 OAK AVE",
      city: "NEWARK",
      state: "DE",
      zip: "19711-0001"
    }
  },
  noEmail: {
    code: "T003",
    name: "No Email Family",
    lastName: "Noemail",
    email: null,
    home: { line1: "3 ELM ST", ...dover }
  },
  needsAddress: {
    code: "T004",
    name: "Needs Address Family",
    lastName: "Homeless",
    status: "NeedsAddress"
  },
  doNotSend: {
    code: "T005",
    name: "Do Not Send Family",
    lastName: "Nosend",
    status: "DoNotSend",
    home: { line1: "5 PINE ST", ...dover }
  },
  moved: {
    code: "T006",
    name: "Moved Away Family",
    lastName: "Moved",
    status: "Moved",
    home: { line1: "6 CEDAR ST", ...dover }
  },
  vacant: {
    code: "T007",
    name: "The Vacants",
    lastName: null,
    home: {
      line1: "7 VACANT LN",
      ...dover,
      verification: "Match-Vacant",
      vacant: true
    }
  },
  asked: {
    code: "T008",
    name: "Already Asked",
    lastName: "Asked",
    asked: true,
    home: { line1: "8 BIRCH RD", ...dover }
  },
  confirmed: {
    code: "T009",
    name: "Already Confirmed",
    lastName: "Confirmed",
    asked: true,
    confirmed: true,
    home: { line1: "9 MAPLE DR", ...dover }
  },
  twoHomes: {
    code: "T010",
    name: "Two Homes Family",
    lastName: "Twohomes",
    home: { line1: "10 HOME ST", ...dover },
    vacation: {
      line1: "1 BEACH RD",
      city: "REHOBOTH BEACH",
      state: "DE",
      zip: "19971-0001"
    }
  }
} satisfies Record<string, Fixture>;

const emailOf = (f: Fixture) =>
  f.email === null ? null : `${f.code.toLowerCase()}@example.test`;

/** "T007" → "00000000-0000-4000-8000-000000000007". */
const idOf = (f: Fixture) =>
  `00000000-0000-4000-8000-${f.code.slice(1).padStart(12, "0")}`;

/** The fixture households by name, for tests: H.testers.id, .name, .email. */
export const H = Object.fromEntries(
  Object.entries(FIXTURES).map(([key, f]) => [
    key,
    { id: idOf(f), name: f.name, email: emailOf(f) }
  ])
) as {
  [K in keyof typeof FIXTURES]: {
    id: string;
    name: string;
    email: (typeof FIXTURES)[K] extends { email: null } ? null : string;
  };
};

export const token = (id: string) => `${id}-token`;

/** Delete every row in every table. */
export async function wipe(db: Db) {
  await db.batch([
    db.delete(outbox),
    db.delete(sendDecisions),
    db.delete(cardsSent),
    db.delete(confirmationRequests),
    db.delete(addresses),
    db.delete(households)
  ]);
}

/** Wipe every table, then load FIXTURES. */
export async function seed(db: Db) {
  const fixtures: Fixture[] = Object.values(FIXTURES);
  const year = new Date().getFullYear();
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  await wipe(db);

  await db.insert(households).values(
    fixtures.map((f) => ({
      id: idOf(f),
      cardName: f.name,
      contactOf: f.contactOf ?? null,
      lastName: f.lastName,
      email: emailOf(f),
      status: f.status ?? "Active",
      lastConfirmedYear: f.confirmed ? year : null,
      confirmToken: token(idOf(f))
    }))
  );

  // D1 limits bound parameters per statement, so one insert per address.
  const [first, ...rest] = fixtures.flatMap((f) =>
    (
      [
        [f.home, "Home"],
        [f.vacation, "Vacation"]
      ] as const
    ).flatMap(([a, homeType]) =>
      a
        ? [
            db.insert(addresses).values({
              verification: "Match-Mailable",
              dpvMatchCode: "Y",
              ...a,
              householdId: idOf(f),
              homeType,
              source: "Import",
              verifiedAt: now
            })
          ]
        : []
    )
  );
  if (first) await db.batch([first, ...rest]);

  await db.insert(confirmationRequests).values(
    fixtures
      .filter((f) => f.asked)
      .map((f) => ({
        householdId: idOf(f),
        year,
        sentAt: weekAgo,
        ...(f.confirmed
          ? { respondedAt: weekAgo, response: "Confirmed" as const }
          : {})
      }))
  );
  await db
    .insert(cardsSent)
    .values({ householdId: idOf(FIXTURES.testers), year: year - 1 });
}
