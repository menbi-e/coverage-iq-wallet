# Coverage IQ Wallet

A web app for the clients of a PR agency in Dubai. Clients load AED credit, ask for stories in the media, and are charged only when a story is live. If a story isn't published, the credit stays theirs.

Live: https://coverage-iq-wallet.vercel.app (test payments only)

## Main features

**Clients**, in English and Arabic, on phone and laptop
- Top up by card, with bonus credit and a VAT receipt
- Choose, filter and compare publications, and plan a campaign within a budget
- Request a story and follow it: requested, pitching, secured, live
- Monthly statements, reward tiers, promo codes and invite rewards
- Sila, a guide who answers questions by fixed rules, by text or voice

**Staff**
- Clients, stories, refunds, publications and promo codes
- Change the money rules without a developer, with a preview of the effect
- An audit log that nobody can edit

## Tools

| Tool | Why |
| --- | --- |
| Next.js, React and TypeScript | Pages and server code in one project, and mistakes are found early |
| Tailwind CSS | Styling next to the page it belongs to |
| Supabase (Postgres) | Login, database and file storage. Money rules run inside the database, and each client can only read their own data |
| Stripe, test mode | Card payments and refunds |
| Gmail, through Nodemailer | Receipts, story updates and reminders |
| PDFKit | PDF statements |
| Vitest | Tests, also against a real local database |
| Vercel | Hosting, and one daily job for emails |

## Run it locally

You need Node.js 22 and Docker.

1. Install the packages:
   ```bash
   npm install
   ```
2. Start a local database. This also runs all migrations:
   ```bash
   npx supabase start
   ```
3. Copy the settings file:
   ```bash
   cp .env.example .env.local
   ```
4. Show the local address and keys, then put `API_URL`, `PUBLISHABLE_KEY` and `SECRET_KEY` in the three Supabase lines of `.env.local`:
   ```bash
   npx supabase status -o env
   ```
5. Start the app and open http://localhost:3000
   ```bash
   npm run dev
   ```

The app works without the Stripe and Gmail values, but then you can't top up and it sends no emails. To put a copy online, or to test payments, see [docs/setup.md](docs/setup.md).

## Environment variables

They go in `.env.local` on your computer and in Vercel, Settings, Environment Variables. Never commit them.

| Name | What it is for | Where to get it |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Address of the database | Supabase, Project Settings, Data API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public key for the browser. Safe to show | Supabase, Project Settings, API Keys |
| `SUPABASE_SECRET_KEY` | Lets the server change balances. **Secret** | Supabase, Project Settings, API Keys |
| `STRIPE_SECRET_KEY` | Payments. Must be a test key. **Secret** | Stripe in test mode, Developers, API keys |
| `STRIPE_WEBHOOK_SECRET` | Proves that a payment message is from Stripe. **Secret** | Stripe, Developers, Webhooks, your webhook |
| `SMTP_USER` | Gmail address that sends the emails | Your Google account |
| `SMTP_APP_PASSWORD` | App password for that address, not the normal one. **Secret** | myaccount.google.com/apppasswords |
| `EMAIL_FROM_NAME` | Sender name people see | You choose it |

Vercel sets `VERCEL_PROJECT_PRODUCTION_URL` itself. It is used for links in emails.

## Database

A local database is set up by `npx supabase start`. For an online project, run these files from `supabase/migrations` in the Supabase SQL Editor, one at a time, in this order:

1. `20261223000000_companies_and_profiles.sql`
2. `20261223120000_wallet.sql`
3. `20261223180000_stories.sql`
4. `20261224120000_admin_tools.sql`
5. `20261225120000_rewards_offers_emails.sql`
6. `20261226120000_request_limits.sql`
7. `20261227120000_extras.sql`
8. `20261228120000_planner_and_guide.sql`
9. `20261229120000_languages.sql`

Never change a file that has already run. Add a new one instead, and update `src/lib/supabase/types.ts` by hand.

### Make someone an admin

1. They sign up in the app like a client.
2. Open `supabase/make-admin.sql`, put in their email, and run it in the SQL Editor (locally: with any Postgres tool, on the `DB_URL` from `npx supabase status -o env`).
3. The result must show one row. No rows means nobody signed up with that email.

## Money rules

- Money is whole fils, never decimals. 1 AED = 100 fils.
- A request puts the price on hold. Only a live story takes it. If it isn't published, all of it comes back.
- The oldest top-up is used first, and paid credit before bonus.
- The rules run in database functions in `supabase/migrations`, mainly the wallet file. The browser can't change a balance, and the history can't be edited.
- The numbers, like bonus and VAT, are in the `settings` table. Staff change them on the Rules page.
- `src/lib/money.ts` only shows amounts before paying. The database works them out again.

Each rule and the function it lives in: [docs/money-rules.md](docs/money-rules.md).

## Tests

```bash
npm run test:unit
```

Runs the tests that need nothing else. For all tests, including the money rules, start the local database first:

```bash
npx supabase start
```

```bash
npm test
```

The tests write made-up data and refuse to run against an online database. If you used the local database by hand, first empty it with `npx supabase db reset`. Before a change goes live, also run `npm run typecheck`, `npm run lint` and `npm run build`.

## Known limits, and what to do before real clients

- **Payments are in test mode.** The app refuses a live Stripe key on purpose. Going live means changing that check in `src/lib/payments.ts`, removing the "test" texts, and checking the full payment and refund flow again.
- **Prices are samples.** Staff must enter the agreed prices on the Publications page, and the "Sample prices" note must be removed.
- **Emails come from a Gmail account**, which has a daily limit and looks less official. Use an email service with the agency's own domain. Do the same for the login emails that Supabase sends.
- **No automatic backups** on the free Supabase plan. Move to a paid plan, and try restoring a backup once.
- **The staff side is in English only.** So are receipts, PDF statements, and the login emails from Supabase.
- The Arabic has not been checked by a native speaker, and voice has not been tested on real phones.
- Changing a password doesn't ask for the old one.
- Discounts, bonus and free features can add up. The Rules page shows the worst case, so check it before changing numbers.
- Have an accountant check the VAT and receipts, and add privacy and terms pages.

## More

- [docs/setup.md](docs/setup.md): Supabase, Stripe, Gmail and Vercel, step by step
- [docs/money-rules.md](docs/money-rules.md): every money rule and where it is
- [docs/how-it-works.md](docs/how-it-works.md): stories, admin tools, rewards, emails, planner, Sila, languages and protection
- [CLAUDE.md](CLAUDE.md): the agreed product rules. `AGENTS.md` is made by Next.js for coding tools
