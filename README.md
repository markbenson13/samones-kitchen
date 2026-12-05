## SAMone's Kitchen — Admin

An admin web app for running a home-cooked Filipino food (ulam) selling and catering business:

- **Orders** — take customer pre-orders for a "Managing day," track payment/delivery status (Pending → For
  dispatch → Delivered), mode of payment (GCash by default, Maya, Bank Transfer, Cash) and where the order came
  from (Viber/Facebook), edit or add items to an existing order
- **Delivery run** — the day's not-yet-delivered orders in walking order (Amina, Soraya, Kiran, Astra, Celeste,
  Lumiere; top floor down, penthouses first). Each runner **Takes** orders into their own basket (it becomes For
  dispatch, and shows as "With <name>" for the other runner), then marks them Delivered / Paid, sets the payment mode
  and adds notes. Statuses only move forward unless explicitly undone. **Works offline** in a normal phone browser
  tab: taps are saved on the phone and sync automatically when signal returns, and the page opens with no signal
  once it has been opened online (service worker `public/sw.js`, production builds only)
- **Sales** — record what was actually made and sold per food item per day, with a "Sale" (discounted) price
  option; a regular order automatically carries its quantity/revenue into Sales so nothing has to be logged twice.
  **Cost** and **Net income** columns per row: the dish's tagged market costs that day (leftovers sold as Sale carry
  none), and for Rice each purchase ("Bigas"/"Rice" on Expenses) spread over the servings sold until the next one
- **Inventory** — stock counts for items made in a batch and sold down over several days (currently desserts),
  instead of made-and-sold-fresh daily like the rest of the menu; restock when a new batch is made, and a sale
  (from here, or from a customer order) draws down the same stock and still logs onto Sales/Dashboard
- **Market Costs** — log a market trip's ingredients, typed, pasted (**Paste list**) or read from a photo of the
  handwritten list (**Scan list**, via Google Gemini). Set the menu of the days the trip buys for (up to 7; same
  menus as Orders — adding the first dish to an empty day also adds Rice), then each item is matched to the dish it
  was bought for: one dish, **Shared** (split evenly across the ticked dishes, e.g. ₱30 over 3 dishes = ₱10 each),
  or **→ Expenses** (rice, utensils, ingredients for stock-tracked desserts — saved on the Expenses page as
  "Market supplies"). The app remembers what each ingredient is bought for, so tags fill themselves and only
  amounts change. Rice, Utensils, Inventory-tracked desserts, old "sale" copies and a day's Sale-only leftovers
  aren't offered as dishes. The table groups each day by dish
- **Insights** — kitchen planning for a date range (last 90 days by default), by category: **Leftovers** (tubs left
  over per dish, how many were later sold at the Sale price, and the value never sold), **What to cook** (a suggested
  number of tubs per dish from its last 6 cooked days — more if it sells out early in the day, the same if it
  only sells out late, less if it keeps having leftovers), and **Days of the week** (average sales/orders per weekday and its best-selling dishes)
- **Expenses** — log other business costs (gas, packaging, delivery, etc.), categorized (Gas/Fuel, Packaging,
  Transportation, Supplies/Equipment, Utilities, Marketing, Withdrawal, Personal Use, Other), with batch category
  edits across selected rows
- **Savings** — a running ledger of money set aside out of the business (e.g. a manual contribution); still
  subtracted from "Available income" on Expenses/Dashboard since it's cash that left the operating till, but kept
  separate from money actually spent
- **Food Items** — set cost price / selling price per dish, active/inactive status
- **Dashboard** — totals and a daily chart for a date range, an independent "Right now" day snapshot (today's
  sales, net income, unpaid orders, pending deliveries), and all-time rankings: Top food items (**By revenue**, or
  **Fastest sellers** — earliest typical sell-out time, desserts excluded) and Top customers (10 shown, "Show all"
  for the rest). Profit per dish is on the Sales page (Cost / Net income columns)
- **Users** — multi-user access with an approval gate (see Authentication below)
- **Dev tools** (local `npm run dev` only — the page 404s in production) — import production's data into the dev
  database: preview row counts, then replace dev's data in one transaction (production is only read). Dev logins
  are kept unless "Also copy users" is ticked. Reads the production address from `PRODUCTION_DATABASE_URL` or,
  if unset, `DATABASE_URL` in `.env`

The app auto-refreshes open pages periodically so data stays current across multiple devices open at once, and
surfaces action results (created/updated/deleted, or a validation error) as an auto-dismissing toast.

### Stack

- [Next.js](https://nextjs.org) (App Router, TypeScript, Tailwind CSS) — pinned to a specific 16.x build; see
  [AGENTS.md](AGENTS.md) before assuming any Next.js API behaves like an older/standard release
- [Prisma](https://www.prisma.io) + Postgres (`@prisma/adapter-pg`) — schema changes are Prisma migrations in
  `prisma/migrations/`, applied automatically on every Vercel deploy (see "Changing the database schema" below)
- [Auth.js (NextAuth v5)](https://authjs.dev) — credentials login plus optional Google OAuth
- [Recharts](https://recharts.org) — dashboard chart
- [Vitest](https://vitest.dev) — unit tests for pure helpers (`src/lib`); everything else is verified by hand
  (or with ad-hoc Playwright scripts) against a throwaway user, since there's no e2e suite

### 1. Set up a Postgres database

Any Postgres works, but [Neon](https://neon.tech) or [Vercel Postgres](https://vercel.com/storage/postgres) are the
easiest to pair with Vercel (free tier, works locally and in production with the same connection string).

Create a database and copy its connection string.

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in:

- `DATABASE_URL` / `DIRECT_URL` — from your Postgres provider
- `AUTH_SECRET` — generate with `npx auth secret`
- `GEMINI_API_KEY` (optional) — enables **Scan list** on Market Costs; a free key from Google AI Studio
  (aistudio.google.com → Get API key; a Gemini app subscription does not include one). `GEMINI_MODEL` optionally
  overrides the model (default `gemini-3.5-flash-lite`)
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (optional) — enables "Sign in with Google" on the login page; see
  the comments in `.env.example` for the redirect URI and approval-gate behavior

### 3. Install dependencies, create the tables, and create your first user

```bash
npm install
npx prisma migrate deploy
npm run create-user -- you@example.com yourPassword "Your Name"
```

Users are stored in the `User` table, not env vars — there's no fixed single admin account. The first user you
create can sign in immediately; anyone who signs in afterwards (via `create-user` again, or Google) needs an
existing user to approve them from the Users page before they can access the app.

### 4. Run locally

```bash
npm run dev
```

Visit `http://localhost:3000` and sign in with the email/password you created above.

### Running tests

```bash
npm test
```

Runs the Vitest unit suite (pure helpers in `src/lib`). Everything else — Server Actions, pages, the auth flow —
is verified manually against a real dev database; see `scripts/create-user.mjs` for spinning up a throwaway
account to test with.

### Git hooks (husky)

`npm install` sets up two git hooks automatically (via the `prepare` script):

- **pre-commit** — runs ESLint (with `--fix`, zero warnings allowed) on just the files being committed
  (`lint-staged`, configured in `package.json`).
- **pre-push** — runs the TypeScript check and the unit tests (`.husky/pre-push`).

If a hook fails, fix what it reports and try again. On Vercel there is no `.git` folder, so husky skips setup
there without failing the build.

### Changing the database schema

1. Edit `prisma/schema.prisma`.
2. Run `npm run db:migrate -- --name short-description` (e.g. `--name add-order-source`). This writes a new SQL
   file under `prisma/migrations/` and applies it to the **dev** database (`.env.development`).
3. Test locally, then commit the migration folder together with the code that uses it.
4. Deploy as usual. The `build` script runs `prisma migrate deploy` before `next build`, so each deployment
   applies any new migrations to the database it's configured with (Preview → dev database, Production →
   production database). If a migration fails, the build fails and the previous deployment stays live.

Don't use `prisma db push` anymore — it changes a database without recording a migration, so the next
`migrate deploy` would find the database out of step with `prisma/migrations/`. `npm run db:status` shows whether
a database has every migration applied.

### Deploying to Vercel

1. Push this repo to GitHub.
2. Import it into [Vercel](https://vercel.com/new).
3. Add the same environment variables from your `.env` (`DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, and the
   `GOOGLE_CLIENT_*` pair if you're using Google sign-in) in the Vercel project settings. `DIRECT_URL` (the
   non-pooled connection, used for migrations) can be left out if the Neon integration already provides
   `DATABASE_URL_UNPOOLED`. Give Preview its own (dev) database: Preview builds run migrations too, so a Preview
   pointed at production would apply unmerged migrations to production.
4. Deploy. The `build` script runs `prisma generate` and `prisma migrate deploy` automatically, creating the
   tables on a fresh database; then run `npm run create-user` (pointed at that database) for your first account.

### Notes

- Prices are stored/display in PHP (₱) by default — change the currency in [src/lib/money.ts](src/lib/money.ts) if needed.
- A `.npmrc` pinning the public npm registry is included because this machine's global npm config points at a
  private registry; it's safe to keep committed.
