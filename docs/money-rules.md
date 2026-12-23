# Money rules

The numbers below are the starting values. They are in the `settings` table, and staff change them in the app on the Rules page. The full list of agreed rules is in [CLAUDE.md](../CLAUDE.md).

## Basics

- All amounts are whole fils in the database and the code (1 AED = 100 fils). Percentages are basis points (1% = 100).
- Balances change only inside database functions, and only the server's secret key can call them. The browser never sends a balance.
- The transaction history can't be edited or deleted. A correction is a new entry.
- A wallet is locked while it changes, so two requests at the same time can't spend the same credit. The balance never goes below zero.

## The rules and where they are

Files are in `supabase/migrations`. A later file can replace a function from an earlier one, so look for the last version of a function.

| Rule | Where |
| --- | --- |
| First top-up from 10,000 AED, later ones from 1,000. Bonus 8% from 25,000 and 10% from 50,000. VAT 5% on the amount paid. | `start_topup`, first in `20261223120000_wallet.sql`. Shown before paying by `quoteTopup` in `src/lib/money.ts`. |
| Credit is added only when Stripe says it is paid, and once per payment. | `add_topup`, last version in `20261227120000_extras.sql`. Called by `src/app/api/stripe/webhook/route.ts`. |
| Every full 10,000 AED includes 1 press release and 1 bio. | `start_topup` saves them on the top-up. |
| Requesting a story holds its price. Only "live" takes it, and live needs a link. | `request_story` and `advance_story`, last versions in `20261225120000_rewards_offers_emails.sql`. They use `hold_credit` and `deduct_hold` in the wallet file. |
| Oldest top-up first, and paid credit before bonus. | `hold_credit` in the wallet file. |
| Not published: the full amount comes back. | `close_story` and `release_hold`. |
| Credit expires after 12 months. Credit on hold doesn't. Credit that comes back after its date gets 30 more days. | `expire_credit`, `private.expire_wallet` and `private.move_hold`. |
| 5% off from the 3rd story in 30 days, or a promo code. Only the better one, at most 10%. Fixed when the story is requested. | `private.story_terms` and `request_story` in the rewards file. |
| Refund after live, by staff only, with a reason. | `refund_story` in `20261224120000_admin_tools.sql`. |
| Cash refund: only unused paid credit, and unused bonus from that top-up is removed. | `approve_refund` and `settle_cash_refund` in the admin tools file, `src/lib/cash-refunds.ts` for Stripe. |
| Tiers at 10,000, 30,000 and 75,000 AED spent on live stories, with free features. | `private.tier_status` and `client_rewards` in the rewards file. |
| Invite reward: 500 AED bonus for both sides, at most 5 a year. | `private.reward_referral` in the extras file. |

## Example

A client tops up 25,000 AED. They pay 26,250 AED with VAT and get 27,000 AED of credit: 25,000 paid and 2,000 bonus. They also get 2 press releases and 2 bios.

## Payments

- Top-up credit is added only by the Stripe webhook, `/api/stripe/webhook`. Coming back from the payment page adds nothing.
- The app refuses to run payments with a live Stripe key. The check is in `src/lib/payments.ts`.
- Always refund from the app. A refund made inside Stripe doesn't change the wallet.

## Changing a money rule

1. Only a number? Change it on the Rules page. It shows the effect first.
2. Anything else is a new migration. Never edit one that has already run.
3. Change the matching text and preview in `src/lib`, and add a test in `tests/db`.
