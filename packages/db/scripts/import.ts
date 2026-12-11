// Import the holiday card master list CSV into D1.
//
//   yarn db:import "<path to Christmas Card Master List.csv>" [--replace] [--remote]
//
// Builds SQL from the CSV and applies it with `wrangler d1 execute` from
// packages/web (which owns the D1 binding). Local by default; --remote writes
// to the deployed database. Refuses to run on a non-empty database unless
// --replace is given, which deletes every household first.
//
// The generated SQL holds real addresses, so it is written to the repo's
// git-ignored data/ folder and deleted afterwards.
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const csvPath = args.find((a) => !a.startsWith("--"));
const replace = args.includes("--replace");
const remote = args.includes("--remote");
if (!csvPath) {
  console.error(
    'Usage: yarn db:import "<master list.csv>" [--replace] [--remote]'
  );
  process.exit(1);
}

const repoRoot = path.resolve(import.meta.dirname, "../../..");
const webDir = path.join(repoRoot, "packages/web");
const target = remote ? "--remote" : "--local";

// ---------- CSV ----------

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((r) => r.some((v) => v.trim()));
  return body.map((r) =>
    Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? "").trim()]))
  );
}

// yarn runs workspace scripts from the package dir; resolve against where
// the user ran the command.
const csvFile = path.resolve(process.env.INIT_CWD ?? process.cwd(), csvPath);
const rows = parseCsv(readFileSync(csvFile, "utf8").replace(/^﻿/, ""));
for (const col of ["card_name", "address_line_1"]) {
  if (!(col in (rows[0] ?? {}))) {
    console.error(`CSV is missing the "${col}" column.`);
    process.exit(1);
  }
}

// ---------- mapping ----------

// Drizzle stores timestamps as epoch milliseconds.
const now = Date.now();
const sql = (v: string | number | boolean | null | undefined): string => {
  if (v === null || v === undefined || v === "") return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "1" : "0";
  return `'${v.replaceAll("'", "''")}'`;
};
const insert = (table: string, values: Record<string, unknown>) =>
  `INSERT INTO "${table}" (${Object.keys(values)
    .map((k) => `"${k}"`)
    .join(", ")}) VALUES (${Object.values(values)
    .map((v) => sql(v as string))
    .join(", ")});`;

const statusOf = (s: string) =>
  ({ active: "Active", "needs address": "NeedsAddress" })[s.toLowerCase()] ??
  "Active";

/** "Yes (Wave 1)" / "2" / "Yes" / "No" / "" -> sent? + note */
function cardSent(value: string): { sent: boolean; note?: string } {
  const v = value.trim().toLowerCase();
  if (!v || v === "no") return { sent: false };
  const wave = v.match(/wave\s*(\d)/)?.[1] ?? (/^\d$/.test(v) ? v : undefined);
  return { sent: true, note: wave ? `Wave ${wave}` : undefined };
}

// Rows with the same card name + contact are one household with several
// addresses (e.g. a home and two vacation homes).
const households = new Map<string, Record<string, string>[]>();
for (const r of rows) {
  const key = `${r.card_name}|${r.contact_of}`;
  households.set(key, [...(households.get(key) ?? []), r]);
}

const statements: string[] = [];
if (replace) {
  statements.push(
    "DELETE FROM send_decisions;",
    "DELETE FROM cards_sent;",
    "DELETE FROM confirmation_requests;",
    "DELETE FROM addresses;",
    "DELETE FROM households;"
  );
}

let addressCount = 0;
for (const group of households.values()) {
  const first = group[0];
  const notes = [
    ...new Set(
      group.flatMap((r) =>
        [r.notes, r.todo && `To do: ${r.todo}`].filter(Boolean)
      )
    )
  ]
    // The "listed at N addresses" note is now represented by the rows.
    .filter((n) => !/^Listed at \d+ addresses/.test(n))
    .join("\n");
  const confirmedYear = Number(first.address_confirmed_year) || null;
  // Households get a UUID; the sheet's household_id column, if any, is ignored.
  const householdId = randomUUID();

  statements.push(
    insert("households", {
      id: householdId,
      card_name: first.card_name,
      contact_of: first.contact_of,
      relationship: first.relationship,
      first_name: first.first_name,
      last_name: first.last_name,
      first_name2: first.first_name_2,
      last_name2: first.last_name_2,
      status: statusOf(first.status ?? ""),
      notes,
      last_confirmed_year: confirmedYear,
      confirm_token: randomBytes(24).toString("base64url"),
      created_at: now,
      updated_at: now
    })
  );

  for (const r of group) {
    if (!r.address_line_1) continue;
    const flags = (r.usps_flags ?? "").toLowerCase();
    const check = r.usps_check ?? "";
    const dpv =
      check === "No Match"
        ? "N"
        : flags.includes("unit number not confirmed")
          ? "S"
          : check.startsWith("Match")
            ? "Y"
            : null;
    statements.push(
      insert("addresses", {
        id: randomUUID(),
        household_id: householdId,
        line1: r.address_line_1,
        line2: r.address_line_2,
        city: r.city,
        state: r.state,
        zip: r.zip,
        home_type: r.home_type === "Vacation" ? "Vacation" : "Home",
        is_current: true,
        source: "Import",
        verification: check || null,
        dpv_match_code: dpv,
        vacant: flags.includes("vacant"),
        no_stat: flags.includes("not receiving mail"),
        verified_at: r.usps_checked_on
          ? Date.parse(`${r.usps_checked_on}T00:00:00Z`)
          : null,
        created_at: now
      })
    );
    addressCount++;
  }

  for (const year of [2019, 2021, 2022]) {
    const { sent, note } = cardSent(first[`sent_${year}`] ?? "");
    if (sent) {
      statements.push(
        insert("cards_sent", { household_id: householdId, year, note })
      );
    }
  }
}

// ---------- apply ----------

function wrangler(...wranglerArgs: string[]): string {
  return execFileSync("npx", ["wrangler", ...wranglerArgs], {
    cwd: webDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"]
  });
}

if (!replace) {
  const out = wrangler(
    "d1",
    "execute",
    "DB",
    target,
    "--json",
    "--command",
    "SELECT COUNT(*) AS n FROM households;"
  );
  const n = JSON.parse(out)[0]?.results?.[0]?.n ?? 0;
  if (n > 0) {
    console.error(
      `The ${remote ? "remote" : "local"} database already has ${n} households. Re-run with --replace to wipe and re-import.`
    );
    process.exit(1);
  }
}

const dataDir = path.join(repoRoot, "data");
mkdirSync(dataDir, { recursive: true });
const sqlFile = path.join(dataDir, `import-${Date.now()}.sql`);
writeFileSync(sqlFile, statements.join("\n") + "\n");
try {
  wrangler("d1", "execute", "DB", target, "--yes", "--file", sqlFile);
} finally {
  rmSync(sqlFile, { force: true });
}

console.log(
  `Imported ${households.size} households and ${addressCount} addresses into the ${remote ? "remote" : "local"} database.`
);
