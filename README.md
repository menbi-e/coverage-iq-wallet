# Coverage IQ Wallet

PR clients load AED credit, request media placements, and are charged only when a story is live. Project rules are in `CLAUDE.md`.

## Run it on your computer

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the values.
3. Run each file in `supabase/migrations`, in order, in the Supabase SQL Editor.
4. `npm run dev`, then open http://localhost:3000

## Checks

- `npm run build`, `npm run typecheck`, `npm run lint`
- `npm run test:unit` needs nothing else.
- `npm test` runs everything. It needs Docker and a throwaway database: run `npx supabase start` first. After changing a migration, run `npx supabase db reset`. It never touches the real project.

## How money works

- All amounts are whole fils (1 AED = 100 fils).
- Balances change only inside the database functions in `supabase/migrations/20261223120000_wallet.sql`, and only the server's secret key can call them.
- Top-up credit is added only by the Stripe webhook, `/api/stripe/webhook`.
- The money rules are in the `settings` table. Admins change them on the Rules page.

## How stories work

- Publications and their sample prices are in the `publications` table. Admins change them on the Publications page.
- A story and its money change together, in the functions in `supabase/migrations/20261223180000_stories.sql`. They call the wallet functions, and only the server's secret key can call them.
- Price and discount are saved on the story when it is requested, so later price changes don't affect it.

## How admin tools work

- They are in `supabase/migrations/20261224120000_admin_tools.sql`. Every change checks that the person is an admin, in the database too, and is written to `audit_log`, which nobody can edit.
- Cash refunds: the credit is put on hold first, then Stripe is asked. If Stripe refuses, the hold is released. If Stripe doesn't answer, the credit stays on hold until the webhook or "Check again" gives the answer.
- The Stripe webhook needs these events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `refund.created`, `refund.updated`, `refund.failed`.
- Always refund from the app. A refund made inside Stripe doesn't change the wallet.

## Make someone an admin

They sign up first. Then run `supabase/make-admin.sql` in the Supabase SQL Editor with their email.
