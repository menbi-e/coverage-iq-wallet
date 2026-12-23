# Project rules

## Product
Coverage IQ Wallet: a web app where PR clients of a Dubai agency load AED credit, request media placements, and are charged only when a story is live. Two roles: client and admin (agency staff). Users are not technical, so use plain words and few clicks. Main message: "Your credit stays yours until your story is live."

## Stack
Next.js, TypeScript, Tailwind, Supabase (login, database), Vercel (region hnd1), Stripe test mode, Gmail SMTP for email.

## Money rules (all numbers editable by admin)
- Store money as whole fils, never decimals.
- Packages: 10,000 / 25,000 / 50,000 AED, or a custom amount. First top-up minimum 10,000, later ones 1,000.
- Bonus per top-up: under 25,000 none; from 25,000 8%; from 50,000 10%.
- VAT: 5% on the amount paid, not on bonus. No VAT on deductions. Example: top up 25,000, pay 26,250, receive 27,000 credit.
- Every full 10,000 AED in a top-up includes 1 press release and 1 bio.
- Credit expires 12 months after its top-up, warning 30 days before. Held credit doesn't expire while held. If a hold is released after its credit expired, that credit gets 30 more days.
- Use the oldest top-up first, and paid credit before bonus.
- Statuses: requested, pitching, secured, live, cancelled. Requesting holds credit. Only live deducts it, and live needs a story link.
- Not enough credit: block the request, save it as a draft, show the exact shortfall and a top-up button. Balance never goes negative.
- Discounts: 5% from the 3rd placement requested in a rolling 30 days (cancelled ones don't count), or a promo code. Only the better one applies, max 10%. Fixed at request time and shown on every deduction.
- Outlet doesn't publish: release the full hold. Client picks another outlet, keeps the credit, or asks for a refund.
- Refund after live: admin only, reason required. Credit returns to the same paid and bonus parts, tier progress drops. If that credit has expired, it gets 30 more days.
- Cash refund: unused paid credit only, not held credit. Unused bonus from that top-up is removed.
- Tiers by net AED deducted on live placements: Silver 10,000 (1 free digital feature), Gold 30,000 (1 more, plus priority pitching), Platinum 75,000 (1 free business feature, plus priority pitching). Each free feature is given once ever. Used ones are not taken back.
- Invite reward: 500 AED bonus credit for both sides, once, when a new client's first top-up is at least 10,000 AED. At most 5 per client a year. Never for yourself or an existing client. If that top-up is refunded in cash, the unused reward is removed from both.
- Nudge when 3,000 AED or less from a tier. Low balance warning under 5,000 AED available.

## Safety rules
- Clients can only ever see their own data (Row Level Security on every table).
- Balances change only through database functions, never from the browser.
- The transaction history can't be edited or deleted. Corrections are new entries.
- Never put keys or passwords in the code.

## Style
Background `#FAF9F7`, text `#141312`, black areas `#0B0A09`, main buttons `#B5532A` with white text. Archivo for headings and big numbers, Manrope for everything else. Square corners, thin lines, lots of space, no gradients or emoji. Works on phone and laptop, with buttons at least 44px high. No dead buttons or "coming soon".

## Working rules
Work in small steps. Test the money logic. Tell me simply what you did and what I need to click.
