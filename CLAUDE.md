# CLAUDE.md

## Commands (run from the repo root)

```bash
yarn dev                 # web app on http://localhost:5173 (admin at /admin) + email preview on :5275
yarn typecheck           # all packages (generates wrangler types first)
yarn lint && yarn format:check
yarn test                # unit tests (node --test, packages/web/app/**/*.test.ts)
yarn test:e2e            # Playwright: starts the app in its `e2e` env on :5199

yarn db:migration <name> # drizzle-kit: write the next D1 migration from schema.ts changes
yarn db:migrate:local    # apply migrations to the local D1 database
yarn db:import "<csv>" [--replace] [--remote]   # load the master list CSV
```

## Structure

```
packages/
  db/   @christmas-cards/db   Drizzle schema (src/schema.ts), D1 migrations, createDb(), import script
  web/  @christmas-cards/web  React Router 8 app on Cloudflare Workers (owns wrangler.jsonc + D1 binding)
  email/ @christmas-cards/email React Email templates (src/emails/) and renderConfirmEmail()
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

- End-to-end tests live in `packages/e2e` and run against the `e2e` wrangler
  environment (own local D1; `SMARTY_URL` points at the stand-in server in
  `packages/e2e/fake-smarty.ts`, which Playwright starts). Tests
  seed and inspect that database directly through wrangler's `getPlatformProxy`
  and `@christmas-cards/db` (`packages/e2e/tests/seed.ts`, `fixtures.ts`).
- `packages/e2e/preview/` tests a deployed app (`playwright.preview.config.ts`,
  `E2E_BASE_URL`): each PR's Preview, and production after a deploy
  (`--grep @public`). Each PR's Preview has its own D1 database,
  `christmas-cards-pr-<n>`, managed by `packages/web/scripts/preview-db.ts`.

## Rules

- No test-only routes or endpoints in the app (no reset/seed/inspect over
  HTTP, even behind a flag). Test setup and teardown go straight to the
  database from `packages/e2e`.

- Schema changes: edit `packages/db/src/schema.ts`, run `yarn db:migration <name>`
  (drizzle-kit generate), then `yarn db:migrate:local`. Never edit applied migrations.
- CI applies migrations to production before deploying the new code, so a
  migration must also work with the code that's already running (add columns
  and tables first; drop or rename only in a later release).
- Columns are snake_case in SQL (`casing: "snake_case"` in both drizzle.config.ts
  and createDb), camelCase in TypeScript. Timestamps are epoch milliseconds.
- Use the relational API (`db.query.households.findMany({ with })`) for reads and
  the query builder for writes; upserts use `onConflictDoUpdate`.
- Household data is private: never commit CSVs, `data/`, `.dev.vars` or `.wrangler/`.
  The one exception is `packages/web/.dev.vars.e2e`, which holds placeholders
  only (never real values) so e2e tests never read a personal `.dev.vars`.
- Don't deploy, create Cloudflare resources or run `--remote` commands without
  asking. Never add `"remote": true` to the `EMAIL` binding: local runs rely on
  Wrangler simulating it so no real email is sent.
- No test modes or fakes inside the app. Test doubles live in `packages/e2e`
  and the app is pointed at them by configuration (e.g. `SMARTY_URL`).
- Emails are designed in `packages/email` with React Email and rendered per
  household when sent; it only builds subject, text and HTML, never sends.
  Keep to what email clients support (no web fonts, background images or
  CSS gradients), and keep the plain-text version in step with the HTML.
- Every email goes through `sendConfirmEmail()`: outbox row (Pending) → `EMAIL`
  binding → Sent/Failed. No environment switches for email.
