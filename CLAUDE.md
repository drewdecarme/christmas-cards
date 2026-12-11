# CLAUDE.md

## Commands (run from the repo root)

```bash
yarn dev                 # web app on http://localhost:5173 (admin at /admin)
yarn typecheck           # all packages (generates wrangler types first)
yarn lint && yarn format:check

yarn db:migration <name> # drizzle-kit: write the next D1 migration from schema.ts changes
yarn db:migrate:local    # apply migrations to the local D1 database
yarn db:import "<csv>" [--replace] [--remote]   # load the master list CSV
```

## Structure

```
packages/
  db/   @address-book/db   Drizzle schema (src/schema.ts), D1 migrations, createDb(), import script
  web/  @address-book/web  React Router 8 app on Cloudflare Workers (owns wrangler.jsonc + D1 binding)
```

- `workers/app.ts` creates a Drizzle client per request and puts it, plus
  `{ env, ctx }`, on the router context (`app/lib/context.ts`). Loaders and
  actions read them with `context.get(dbContext)` / `context.get(cloudflareContext)`.
- `/confirm/:token` is public; everything under `/admin` runs the
  `requireAdmin` middleware (`app/lib/auth.server.ts`), which verifies the
  Cloudflare Access JWT and fails closed in production.
- Addresses are never updated in place: `replaceAddress()` adds a row and
  retires the previous current address of the same `homeType`.
- `mailingAddress()` picks the current Home address, else the first current one.

## Rules

- Schema changes: edit `packages/db/src/schema.ts`, run `yarn db:migration <name>`
  (drizzle-kit generate), then `yarn db:migrate:local`. Never edit applied migrations.
- Columns are snake_case in SQL (`casing: "snake_case"` in both drizzle.config.ts
  and createDb), camelCase in TypeScript. Timestamps are epoch milliseconds.
- Use the relational API (`db.query.households.findMany({ with })`) for reads and
  the query builder for writes; upserts use `onConflictDoUpdate`.
- Household data is private: never commit CSVs, `data/`, `.dev.vars` or `.wrangler/`.
- Don't deploy, create Cloudflare resources, run `--remote` commands or set
  `EMAIL_MODE=send` without asking.
