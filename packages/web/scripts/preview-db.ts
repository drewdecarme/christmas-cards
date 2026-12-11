/**
 * Each pull request's Preview gets its own D1 database,
 * christmas-cards-pr-<n>, so a PR's migrations and data never reach
 * another PR (or production). CI runs:
 *
 *   node scripts/preview-db.ts up <pr>     after `yarn build`, before `wrangler preview`
 *   node scripts/preview-db.ts down <pr>   when the PR closes
 *
 * `up` creates the database if needed, applies every migration to it, and
 * points the build's Preview config (build/server/wrangler.json, which
 * `wrangler preview` reads) at it. wrangler.jsonc itself is never changed.
 *
 * This script only ever touches databases named christmas-cards-pr-<number>.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const web = resolve(import.meta.dirname, "..");
const builtConfig = join(web, "build/server/wrangler.json");
const migrationsDir = resolve(web, "../db/migrations");

const [command, pr] = process.argv.slice(2);
if (!["up", "down"].includes(command ?? "") || !/^[1-9]\d*$/.test(pr ?? "")) {
  console.error(
    "Usage: node scripts/preview-db.ts <up|down> <pull request number>"
  );
  process.exit(1);
}
const name = `christmas-cards-pr-${pr}`;

function wrangler(args: string[]): string {
  return execFileSync("npx", ["wrangler", ...args], {
    cwd: web,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"]
  });
}

function findDatabase(): string | undefined {
  const list = JSON.parse(wrangler(["d1", "list", "--json"])) as {
    uuid: string;
    name: string;
  }[];
  return list.find((db) => db.name === name)?.uuid;
}

if (command === "down") {
  if (findDatabase()) {
    wrangler(["d1", "delete", name, "--skip-confirmation"]);
    console.log(`Deleted ${name}.`);
  } else {
    console.log(`${name} doesn't exist; nothing to delete.`);
  }
  process.exit(0);
}

// up
let id = findDatabase();
if (!id) {
  wrangler(["d1", "create", name, "--no-update-config"]);
  id = findDatabase();
  if (!id)
    throw new Error(
      `Created ${name} but can't find it in \`wrangler d1 list\`.`
    );
  console.log(`Created ${name} (${id}).`);
} else {
  console.log(`Using ${name} (${id}).`);
}

// Wrangler applies migrations only to top-level databases, so give it a
// config that holds just this one.
const dir = mkdtempSync(join(tmpdir(), "preview-db-"));
const migrationConfig = join(dir, "wrangler.json");
writeFileSync(
  migrationConfig,
  JSON.stringify({
    name: `${name}-migrations`,
    d1_databases: [
      {
        binding: "DB",
        database_name: name,
        database_id: id,
        migrations_dir: migrationsDir
      }
    ]
  })
);
console.log(
  wrangler([
    "d1",
    "migrations",
    "apply",
    "DB",
    "--remote",
    "--config",
    migrationConfig
  ])
);

// Point the built Preview config at this database.
const config = JSON.parse(readFileSync(builtConfig, "utf8"));
const db = config.previews?.d1_databases?.find(
  (d: { binding: string }) => d.binding === "DB"
);
if (!db)
  throw new Error(
    `${builtConfig} has no Preview DB binding. Run \`yarn build\` first.`
  );
db.database_name = name;
db.database_id = id;
writeFileSync(builtConfig, JSON.stringify(config));
console.log(`The built Preview now uses ${name}.`);
