# address-book

Keeps our holiday card address list current: every household in a database, a
yearly email asking each household to confirm its address, and an admin page to
review changes and export mailing labels.

- **Households** get a private link (`/confirm/<token>`) that shows only their
  own address. They tap "Yes, that's right" or enter a new address, which is
  checked against USPS data with Smarty before it's saved.
- **Admin** (`/admin`, behind Cloudflare Access): filter households (not
  confirmed this year, USPS flags, missing email, needs address, missing last
  name), edit details, see address history, send the yearly emails and
  reminders, export a labels CSV.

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
open and emails are only printed to the dev server log (`EMAIL_MODE=log`).

## Configuration

| Name                                  | Where                                        | Purpose                                                                               |
| ------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------- |
| `SMARTY_AUTH_ID`, `SMARTY_AUTH_TOKEN` | secret (`.dev.vars` / `wrangler secret put`) | Address verification                                                                  |
| `APP_URL`                             | `wrangler.jsonc` var                         | Base URL for confirm links in emails                                                  |
| `EMAIL_MODE`                          | var                                          | `log` (default) or `send`                                                             |
| `EMAIL_FROM`, `EMAIL_FROM_NAME`       | var                                          | Sender; the domain must be onboarded to Email Service                                 |
| `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`    | var                                          | Cloudflare Access team domain (`<team>.cloudflareaccess.com`) and application AUD tag |

In production the admin refuses every request until both Access vars are set.

## Deploying (not done yet)

1. `wrangler d1 create address-book` and put the id in `packages/web/wrangler.jsonc`.
2. `yarn workspace @address-book/web db:migrate:remote`
3. `yarn db:import "<csv>" --remote`
4. Create a Cloudflare Access application for `<host>/admin*` allowing only
   our emails; set `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`.
5. Onboard the sending domain (`wrangler email sending enable <domain>`), set
   `EMAIL_FROM`, `APP_URL`, and `EMAIL_MODE=send`.
6. `wrangler secret put SMARTY_AUTH_ID` / `SMARTY_AUTH_TOKEN`, then deploy.
