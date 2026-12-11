# Architecture

How the Christmas cards app fits together, from the outside in.

## 1. The big picture

```
 Household (phone/email)              Admins
        │                                 │
        │ /confirm/<token>                │ /admin/*
        ▼                                 ▼
 ┌────────────────────── Cloudflare ─────────────────────────┐
 │                         Cloudflare Access (login)          │
 │                                 │                          │
 │   ┌─────────── One Worker (packages/web) ──────────────┐   │
 │   │ workers/app.ts  →  React Router  →  routes          │   │
 │   │                          │                          │   │
 │   │          lib/* (Smarty, email, auth, households)    │   │
 │   └───────────┬──────────────────────┬─────────────────┘   │
 │               │ Drizzle              │ send_email binding   │
 │               ▼                      ▼                      │
 │          D1 (SQLite)          Email Service ──► inboxes     │
 └───────────────────────────────────────────────────────────┘
                 │
                 └── Smarty API (address checks, over HTTPS)
```

Everything runs as **one Cloudflare Worker**. It serves both the public confirm
page and the admin pages, and reads and writes one **D1 database**.

## 2. The repo: two packages

```
packages/
  db/    the data layer: schema, migrations, import script
  web/   the app: Worker entry point, routes, pages, server logic
```

- **`db`** (`@christmas-cards/db`) knows nothing about web pages. It describes the
  tables (`src/schema.ts`) and exports `createDb()`, which wraps D1 in Drizzle.
  It also holds the SQL migrations (`migrations/`) and the CSV import script
  (`scripts/import.ts`).
- **`web`** (`@christmas-cards/web`) depends on `db`. It owns `wrangler.jsonc`,
  which declares the D1 database, the email binding and the settings.

Turborepo runs `dev`, `typecheck` and `build` across both packages. Yarn
workspaces link `@christmas-cards/db` into `web`.

## 3. The data model

```
households ──┬── addresses             (many; history kept)
             ├── confirmation_requests (one per year)
             └── cards_sent            (one per year)
```

- **`households`**: one row per card sent. It holds a UUID, the card name, first and last names (for NCOA), email and phone, a
  status (`Active` / `NeedsAddress` / `DoNotSend` / `Moved`), and the secret
  `confirm_token` used in the household's link.
- **`addresses`**: these are **never edited in place**. `replaceAddress()`
  (`app/lib/households.server.ts`) adds a new row marked `is_current` and
  switches off the previous current address of the same `home_type`, so every
  household keeps its full history. Each row also records where it came from
  (`Import`, `Admin`, `Household`, `ReturnedMail`, `NCOA`) and the USPS check
  results (DPV match code, vacant, no-stat).
- **`confirmation_requests`**: one row per household per year, with when it was
  emailed, when it was reminded, when it answered, and whether it `Confirmed` or
  `Updated`.
- **`cards_sent`**: which years each household got a card.

When a household has several current addresses (for example a home and a
vacation house), the **mailing address** is the `Home` one. `mailingAddress()`
in `app/lib/address.ts` decides that.

Columns are snake_case in SQL and camelCase in TypeScript; timestamps are epoch
milliseconds.

## 4. What happens on each request

1. A request reaches the Worker at `workers/app.ts`.
2. That file creates a Drizzle client for D1 and puts it, along with the
   Cloudflare `env` and `ctx`, into **React Router's request context**
   (`app/lib/context.ts`).
3. React Router matches the URL to a route in `app/routes.ts`.
4. Any **middleware** on the matched routes runs first. For admin routes, that's
   the Access check.
5. The route's **loader** (for viewing) or **action** (for form submissions)
   runs on the server. It gets the database with `context.get(dbContext)` and
   the settings with `context.get(cloudflareContext)`.
6. React renders the page on the server and sends back HTML. Forms are plain
   HTML forms posting back to the same URL, so they work without JavaScript.

Code in files ending in `.server.ts` never ships to the browser. That covers the
Smarty keys, email sending and the database queries.

## 5. The household flow (`/confirm/:token`)

```
email/text link ──► page: "Is this still your mailing address?" + address
                        │
        ┌───────────────┴──────────────┐
  "Yes, that's right"          "No, it's changed"
        │                              │
  record Confirmed              type the new address
                                       │
                               Smarty checks it with USPS
                     ┌─────────────────┼─────────────────┐
                  verified        unit missing         not found
                     │            or unknown               │
             "Is this right?"   ask them to fix     ask them to fix
             (cleaned-up        (or save anyway)    (or save anyway)
              version)
                     │
             save: new address row, old one → history,
             record Updated, store any email/phone they gave
```

Code: `app/routes/confirm.tsx` (action intents `confirm`, `check`, `save`,
`save-anyway`), `app/lib/smarty.server.ts`, `app/lib/households.server.ts`.

- The **token** is the only thing that identifies a household. It's 24 random
  bytes, so links can't be guessed, and the page shows only that one household's
  address.
- When saving, the server **checks the address with Smarty again** instead of
  trusting the hidden form fields, so an edited page can't mark a bad address as
  verified.
- Without Smarty keys (or if Smarty can't be reached), addresses are saved as
  "Unverified" instead of failing.

## 6. The admin flow (`/admin/*`)

Every admin route sits under one layout (`app/routes/admin/layout.tsx`), and its
middleware runs `requireAdmin` (`app/lib/auth.server.ts`):

- **In production:** Cloudflare Access puts a login screen in front of `/admin`.
  After sign-in, Access adds a signed JWT (`cf-access-jwt-assertion`) to every
  request, and the app verifies it against the team's public keys, issuer and
  `CLOUDFLARE_ACCESS_AUD`. If Access isn't configured, the admin refuses every request
  instead of leaving the pages open.
- **Locally:** with no `CLOUDFLARE_ACCESS_AUD` set in dev, the check is skipped.

| Page                    | What it does                                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/admin`                | Household list with filters: not confirmed this year, USPS flags, missing email, needs address, missing last name                                |
| `/admin/households/:id` | Opens beside the list: edit names and contact details, add or replace addresses (checked with Smarty), mark a card sent, manage the confirm link |
| `/admin/send`           | Shows who would get the first request or a reminder, then sends once "I've reviewed this list" is ticked                                         |
| `/admin/export.csv`     | Labels file: one mailing address per `Active` household                                                                                          |

The list (`routes/admin/households.tsx`) is a layout route. Selecting a
household renders `routes/admin/household.tsx` in its `<Outlet />`, and the
list collapses to one column so the two sit side by side. The URL's filter and
search stay in place while a household is open, and the list's loader skips
reloading when only the selected household changes. The household page is
split into sections built with `Section` (`app/components/admin.tsx`): title
and description on the left, content or form on the right.

## 7. Email

`app/lib/email.server.ts` writes a text and HTML version of the email: the
address on file plus a "Confirm or update" button linking to
`<site>/confirm/<token>`, where `<site>` is the address the admin is using
(production or a Preview), so there's no URL setting.

Every email takes the same path, in every environment:

1. It's written to the `outbox` table as `Pending`.
2. It's handed to Cloudflare Email Service through the `EMAIL` binding.
3. The outbox row becomes `Sent` (with `sent_at`) or `Failed` (with the
   error), and only a sent email records `sent_at` / `reminded_at` on the
   household.

There's no setting that changes this. What differs is the binding itself:
when the app runs locally (dev, Playwright, CI), Wrangler simulates it and
nothing is delivered; deployed, it sends. The send page's safeguards are the
admin login, the recipient list, and the "I've reviewed this list" box.

## 8. Settings and secrets

- **Vars in `wrangler.jsonc`** (not secret): `EMAIL_FROM`, `CLOUDFLARE_ACCESS_TEAM_DOMAIN`, `CLOUDFLARE_ACCESS_AUD`.
- **Secrets** (`.dev.vars` locally, `wrangler secret put` in production,
  `wrangler preview base-config secret put` for Previews): `EMAIL_FROM_NAME`,
  `EMAIL_REPLY_TO`, `SMARTY_AUTH_ID`, `SMARTY_AUTH_TOKEN`.
- `wrangler types` (run by `yarn typecheck`) turns these into the TypeScript
  `Env` type, using `.dev.vars.example` for the secret names, so a typo in a
  setting name is a compile error.

## 9. Changing the schema and loading data

- **Schema changes:** edit `packages/db/src/schema.ts`, run
  `yarn db:migration <name>` (drizzle-kit writes the SQL into
  `packages/db/migrations/`), then `yarn db:migrate:local`. Wrangler applies the
  same migrations to production with `--remote`. Never edit an applied
  migration.
- **Loading data:** `yarn db:import "<csv>"` turns the master list into SQL and
  runs it with wrangler. Rows that share a card name become one household with
  several addresses. It refuses to import into a non-empty database unless
  `--replace` is passed.

## 10. Local vs. production

|             | Local (`yarn dev`)                       | Production                 |
| ----------- | ---------------------------------------- | -------------------------- |
| Database    | SQLite file in `packages/web/.wrangler/` | D1                         |
| Admin login | open                                     | Cloudflare Access          |
| Email       | printed to the log                       | sent through Email Service |
| Smarty      | optional (keys in `.dev.vars`)           | Worker secrets             |

The Vite dev server runs the code in Cloudflare's Worker runtime
(`@cloudflare/vite-plugin`), so local behavior matches production apart from the
settings above.
