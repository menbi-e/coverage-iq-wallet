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
- Credit is added only by the Stripe webhook, `/api/stripe/webhook`.
- The money rules are in the `settings` table.

## Make someone an admin

They sign up first. Then run `supabase/make-admin.sql` in the Supabase SQL Editor with their email.
