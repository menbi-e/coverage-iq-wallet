# Coverage IQ Wallet

PR clients load AED credit, request media placements, and are charged only when a story is live. Project rules are in `CLAUDE.md`.

## Run it on your computer

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the two `NEXT_PUBLIC_` values from Supabase.
3. Run the SQL in `supabase/migrations` in the Supabase SQL Editor.
4. `npm run dev`, then open http://localhost:3000

## Checks

`npm run build`, `npm run typecheck`, `npm run lint`

## Make someone an admin

They sign up first. Then run `supabase/make-admin.sql` in the Supabase SQL Editor with their email.
