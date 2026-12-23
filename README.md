# Coverage IQ Wallet

PR clients load AED credit, request stories in the media, and are charged only when a story is live. Project rules are in `CLAUDE.md`.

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

## How rewards, offers and emails work

- They are in `supabase/migrations/20261225120000_rewards_offers_emails.sql`. Tiers and free features are counted from the live stories every time, so a refund lowers a tier by itself. Nothing is stored that could be out of date.
- Free features cost 0, have no transactions, and don't count towards a tier or the discount for several stories.
- A promo code counts as used while its story is requested, pitching, secured or live. The better of the code and the discount for several stories applies, never both.
- Reminders have one source, `private.current_nudges`. The app, the notifications and the emails all use it, so an amount is always the one of now.
- Emails wait in the `emails` table and are sent through Gmail after a page or action has answered. A failed one is tried again up to 6 times. If the connection breaks at the last moment, the email may have arrived, so it isn't sent again.
- Vercel also calls `/api/emails` once a day (`vercel.json`), at about 10:00 in Dubai, for reminders and retries on quiet days.
- Without `SMTP_USER` and `SMTP_APP_PASSWORD` no emails are sent and everything else works. Emails that waited too long are dropped: 14 days for receipts and refunds, 3 days for the rest.

## How the extras work

They are in `supabase/migrations/20261227120000_extras.sql`.

- Invite rewards are decided inside `add_topup`, when a new client's first top-up is paid, so a payment that arrives twice can't pay twice. They are bonus credit. The amounts and limits are on the Rules page.
- A new client doesn't count if they share a company email domain, a company name or an inbox with the inviter or with an existing client. Free email domains, like Gmail, are compared by the full address.
- When that first top-up is paid back in cash, unused rewards are removed from both. Credit on hold is removed if it comes back later. If Stripe takes a finished refund back afterwards, the reward isn't given again by itself.
- Statements add up the transaction history by month, in Dubai time. If the sum isn't exactly the balance in the history, the page shows an error instead of a wrong number. The PDF uses the fonts in `src/assets/fonts`, which are free to use (see the license files there).
- Screenshots are in the private storage bucket `story-screenshots`, which the migration makes. PNG, JPG or WebP, up to 4 MB. They only open through the app, after the database has checked who asks.
- Badges and streaks are counted from the live stories every time. Nothing is stored.

## How the planner and the guide work

They are in `supabase/migrations/20261228120000_planner_and_guide.sql`.

- Suggestions are fixed rules in `src/lib/planner.ts`: goal, sector, price and order. No AI. The page shows the same rules in words, so change both together. They only use what admins fill in on the Publications page, like markets, languages and sectors.
- `request_plan` calls the normal `request_story` for each story, in one transaction. If one fails, goes over the budget or over the balance, nothing is requested. The same plan sent twice counts once.
- Sila, the guide, only reads. Tips are in `src/lib/guide.ts`. If its data can't be loaded it isn't shown and the page works. "Listen" uses the browser's own English voice, and is hidden when there is none.
- Closing the guide lasts until the browser is closed. Turning it off is saved on the profile.

## How the app is protected

- Every page has a content policy (`src/proxy.ts`), so only our own scripts run. The other security headers are in `next.config.ts`.
- Repeated requests are counted in the database (`src/lib/limits.ts`): logging in, signing up, password links, top-ups, story requests and downloads. Wrong promo codes are limited inside the database.
- If the secret key or the count isn't available, people are let through. Supabase has its own limits on logging in.
- Links must be normal web links. Pages show the real site name next to them.

## Realistic texts for Noor Skin

`supabase/clean-noor-skin-texts.sql` replaces test words in that company's stories. It isn't a migration. Run it by hand in the Supabase SQL Editor. It undoes everything if any amount, status or date would change.

## Make someone an admin

They sign up first. Then run `supabase/make-admin.sql` in the Supabase SQL Editor with their email.
