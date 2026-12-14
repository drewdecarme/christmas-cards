import { relations } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";

export const householdStatuses = [
  "Active",
  "NeedsAddress",
  "DoNotSend",
  "Moved"
] as const;
export const homeTypes = ["Home", "Vacation"] as const;
/** Where an address came from. */
export const addressSources = [
  "Import",
  "Admin",
  "Household",
  "ReturnedMail",
  "NCOA"
] as const;
/** OptedOut: the household asked to come off the card list. */
export const confirmationResponses = [
  "Confirmed",
  "Updated",
  "OptedOut"
] as const;
/** Household details a household can change from its confirm link. */
export const householdDetailFields = [
  "cardName",
  "firstName",
  "lastName",
  "firstName2",
  "lastName2",
  "email",
  "phone"
] as const;
/** Whether a household gets a card in a given year. */
export const sendDecisionValues = ["Send", "Skip"] as const;
export const emailKinds = ["request", "reminder"] as const;
/** Pending: written, not yet handed off. Sent: accepted by Email Service. */
export const emailStatuses = ["Pending", "Sent", "Failed"] as const;

export type HouseholdStatus = (typeof householdStatuses)[number];
export type HomeType = (typeof homeTypes)[number];
export type AddressSource = (typeof addressSources)[number];
export type ConfirmationResponse = (typeof confirmationResponses)[number];
export type SendDecision = (typeof sendDecisionValues)[number];
export type EmailKind = (typeof emailKinds)[number];
export type EmailStatus = (typeof emailStatuses)[number];
export type HouseholdDetailField = (typeof householdDetailFields)[number];

const id = () =>
  text()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const timestamp = () => integer({ mode: "timestamp_ms" });

export const households = sqliteTable("households", {
  id: id(),
  /** Name exactly as printed on the card / label. */
  cardName: text().notNull(),
  /** Whose contact this is (Drew or Heather). */
  contactOf: text(),
  relationship: text(),
  /** First/last names are what NCOA matches on. */
  firstName: text(),
  lastName: text(),
  firstName2: text(),
  lastName2: text(),
  email: text(),
  phone: text(),
  status: text({ enum: householdStatuses }).notNull().default("Active"),
  notes: text(),
  /** Last year the household (or we) confirmed the address. */
  lastConfirmedYear: integer(),
  /** Secret for the /confirm/:token link. */
  confirmToken: text().notNull().unique(),
  createdAt: timestamp()
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: timestamp()
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date())
});

/**
 * Addresses are never overwritten: a change adds a row and flips isCurrent,
 * so every household keeps its full history.
 */
export const addresses = sqliteTable(
  "addresses",
  {
    id: id(),
    householdId: text()
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    line1: text().notNull(),
    line2: text(),
    city: text().notNull(),
    state: text().notNull(),
    zip: text().notNull(),
    homeType: text({ enum: homeTypes }).notNull().default("Home"),
    isCurrent: integer({ mode: "boolean" }).notNull().default(true),
    source: text({ enum: addressSources }).notNull(),
    /** Smarty summary ("Match-Mailable", "Match-Vacant", "No Match") or "Unverified". */
    verification: text(),
    /** USPS DPV match code: Y = confirmed, S = unit not confirmed, D = unit missing, N = no match. */
    dpvMatchCode: text(),
    vacant: integer({ mode: "boolean" }).notNull().default(false),
    noStat: integer({ mode: "boolean" }).notNull().default(false),
    verifiedAt: timestamp(),
    createdAt: timestamp()
      .notNull()
      .$defaultFn(() => new Date())
  },
  (t) => [
    index("addresses_household_current_idx").on(t.householdId, t.isCurrent)
  ]
);

/** One row per household per year we asked them to confirm. */
export const confirmationRequests = sqliteTable(
  "confirmation_requests",
  {
    id: id(),
    householdId: text()
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    year: integer().notNull(),
    sentAt: timestamp(),
    remindedAt: timestamp(),
    respondedAt: timestamp(),
    response: text({ enum: confirmationResponses }),
    /** Details the household changed from its link this year, for review. */
    changedFields: text({ mode: "json" }).$type<HouseholdDetailField[]>()
  },
  (t) => [
    uniqueIndex("confirmation_requests_household_year_idx").on(
      t.householdId,
      t.year
    )
  ]
);

export const cardsSent = sqliteTable(
  "cards_sent",
  {
    householdId: text()
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    year: integer().notNull(),
    /** e.g. "Wave 1" */
    note: text()
  },
  (t) => [primaryKey({ columns: [t.householdId, t.year] })]
);

/**
 * This year's card list. A row is written only when someone ticks or unticks
 * a household; no row means "not decided", which counts as Send. Household
 * status still wins: DoNotSend and Moved are never sent.
 */
export const sendDecisions = sqliteTable(
  "send_decisions",
  {
    householdId: text()
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    year: integer().notNull(),
    decision: text({ enum: sendDecisionValues }).notNull(),
    decidedAt: timestamp()
      .notNull()
      .$defaultFn(() => new Date())
  },
  (t) => [primaryKey({ columns: [t.householdId, t.year] })]
);

/** Every confirmation email the app sent or tried to send, newest last. */
export const outbox = sqliteTable(
  "outbox",
  {
    id: id(),
    householdId: text().references(() => households.id, {
      onDelete: "set null"
    }),
    to: text().notNull(),
    kind: text({ enum: emailKinds }).notNull(),
    subject: text().notNull(),
    text: text().notNull(),
    html: text().notNull(),
    status: text({ enum: emailStatuses }).notNull(),
    error: text(),
    /** When Email Service accepted it. */
    sentAt: timestamp(),
    createdAt: timestamp()
      .notNull()
      .$defaultFn(() => new Date())
  },
  (t) => [index("outbox_to_idx").on(t.to)]
);

export const householdsRelations = relations(households, ({ many }) => ({
  addresses: many(addresses),
  requests: many(confirmationRequests),
  cardsSent: many(cardsSent),
  sendDecisions: many(sendDecisions)
}));

export const addressesRelations = relations(addresses, ({ one }) => ({
  household: one(households, {
    fields: [addresses.householdId],
    references: [households.id]
  })
}));

export const confirmationRequestsRelations = relations(
  confirmationRequests,
  ({ one }) => ({
    household: one(households, {
      fields: [confirmationRequests.householdId],
      references: [households.id]
    })
  })
);

export const cardsSentRelations = relations(cardsSent, ({ one }) => ({
  household: one(households, {
    fields: [cardsSent.householdId],
    references: [households.id]
  })
}));

export const sendDecisionsRelations = relations(sendDecisions, ({ one }) => ({
  household: one(households, {
    fields: [sendDecisions.householdId],
    references: [households.id]
  })
}));

export type Household = typeof households.$inferSelect;
export type Address = typeof addresses.$inferSelect;
export type NewAddress = typeof addresses.$inferInsert;
