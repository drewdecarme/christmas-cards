# christmas-cards

Keeps our holiday card address list current: every household in a database, a
yearly email asking each household to confirm its address, and an admin page to
review changes and export mailing labels.

- **Households** get a private link (`/confirm/<token>`) that shows only their
  own address. They tap "Yes, that's right" or enter a new address, which is
  checked against USPS data with Smarty before it's saved. From the same link
  they can correct their names, email and phone, or ask to come off the list
  (and change their mind later).
- **Admin** (`/admin`, behind Cloudflare Access): a yearly overview, filter
  households (not confirmed this year, USPS flags, missing email, needs
  address, missing last name), edit details, see address history and what
  households changed, send the yearly emails and reminders, print Avery 8163
  label sheets or export a labels CSV.

## Stack

React Router 8 (framework mode) on Cloudflare Workers · D1 · Drizzle ORM ·
Cloudflare Email Service · Cloudflare Access · Smarty US Street API.
Yarn 4 workspaces + Turborepo. See [ARCHITECTURE.md](ARCHITECTURE.md) for how
the pieces fit together.

## Local setup

```bash
yarn install
cp packages/web/.dev.vars.example packages/web/.dev.vars   # optional: Smarty keys
yarn db:migrate:local
yarn db:import "/path/to/Christmas Card Master List.csv"
yarn dev                                                   # http://localhost:5173/admin
```

Without Smarty keys, addresses are saved as "Unverified". Locally `/admin` is
open, and emails are simulated by Wrangler: they're recorded in the `outbox`
table as Sent, but nothing is delivered.

## Tests

```bash
yarn workspace @christmas-cards/e2e playwright install chromium   # once
yarn test:e2e
```

Playwright starts the app with `CLOUDFLARE_ENV=e2e` on port 5199. That
environment has its own local database (your dev data is never touched),
records emails in the `outbox` table (Wrangler simulates sending), and checks
addresses against a stand-in Smarty server (`packages/e2e/fake-smarty.ts`,
which Playwright starts on port 5198; the env's `SMARTY_URL` points there).
Before each test,
Playwright opens that database directly (wrangler's `getPlatformProxy`) and
reloads the known households in `packages/e2e/tests/seed.ts`; the app has no
test-only endpoints.

## CI and Previews

`.github/workflows/ci.yml`:

- **Every PR push:** typecheck, lint, format and the suite above. Then the PR
  gets a Preview at `pr-<n>.christmas-cards.drewdecarme.com` with its own
  database, `christmas-cards-pr-<n>` (`packages/web/scripts/preview-db.ts`
  creates and migrates it). The preview tests (`packages/e2e/preview/`,
  `yarn test:preview`) then check it for real: Access guards the admin, a
  confirmation email reaches the CI Gmail (read over IMAP; the PR comment says
  inbox or spam), and its link updates an address through real Smarty.
- **PR closed:** the Preview and its database are deleted.
- **Merge to main:** `.github/workflows/deploy.yml` migrates the production
  database, builds, deploys, and runs the preview tests tagged `@public`
  against production. CI doesn't run again: main's ruleset only merges PRs
  whose checks passed while up to date with main. "Run workflow" on that
  workflow redeploys main by hand.

GitHub secrets: `CLOUDFLARE_API_TOKEN` (Workers and D1 edit),
`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ACCESS_CLIENT_ID` / `CLOUDFLARE_ACCESS_CLIENT_SECRET` (an
Access service token the Previews' Access app allows), `E2E_GMAIL_ADDRESS`,
`E2E_GMAIL_APP_PASSWORD`. The app's secrets (`EMAIL_FROM_NAME`, `EMAIL_REPLY_TO`,
`SMARTY_AUTH_ID`, `SMARTY_AUTH_TOKEN`) are set once on the Worker, for
production with `wrangler secret put` and for Previews with
`wrangler preview base-config secret put`.

## Configuration

| Name                                                     | Where                                        | Purpose                                                                               |
| -------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------- |
| `SMARTY_AUTH_ID`, `SMARTY_AUTH_TOKEN`                    | secret (`.dev.vars` / `wrangler secret put`) | Address verification                                                                  |
| `EMAIL_FROM`                                             | var                                          | Sender address; the domain must be onboarded to Email Service                         |
| `EMAIL_FROM_NAME`                                        | secret (`.dev.vars` / `wrangler secret put`) | Sender name and sign-off; a secret to keep our names out of this public repo          |
| `EMAIL_REPLY_TO`                                         | secret (`.dev.vars` / `wrangler secret put`) | Where replies go; the sending subdomain receives no mail                              |
| `CLOUDFLARE_ACCESS_TEAM_DOMAIN`, `CLOUDFLARE_ACCESS_AUD` | var                                          | Cloudflare Access team domain (`<team>.cloudflareaccess.com`) and application AUD tag |

In production the admin refuses every request until both Access vars are set.

## Deploying (not done yet)

1. `wrangler d1 create christmas-cards` and put the id in `packages/web/wrangler.jsonc`.
2. `yarn workspace @christmas-cards/web db:migrate:remote`
3. `yarn db:import "<csv>" --remote`
4. Create a Cloudflare Access application for `<host>/admin*` allowing only
   our emails; set `CLOUDFLARE_ACCESS_TEAM_DOMAIN` and `CLOUDFLARE_ACCESS_AUD`.
5. Onboard `christmas-cards.drewdecarme.com` in the dashboard (Compute →
   Email Service → Email Sending). Emails come from
   `nice-list@christmas-cards.drewdecarme.com`; deployed, the `EMAIL`
   binding sends for real.
6. `wrangler secret put SMARTY_AUTH_ID` / `SMARTY_AUTH_TOKEN` /
   `EMAIL_REPLY_TO`, then deploy.
