# Setting up your own copy online

For running it on your own computer, see the [README](../README.md). Never put a key in the code. Keys belong in `.env.local` and in Vercel.

## 1. Supabase

1. Make a project at supabase.com.
2. Open the SQL Editor and run each file in `supabase/migrations`, one at a time, in the order of the [README](../README.md#database). They also add 15 sample publications and the private storage bucket for screenshots.
3. Under Authentication, URL Configuration, set the Site URL to your address and add `https://your-address/**` to the Redirect URLs.
4. The confirm and password emails are sent by Supabase itself. The built-in sender only allows a few emails an hour, so add your own SMTP sender under Authentication before real use.

New tables are not open to the API by themselves. Each migration gives exactly the access that is needed, so a new one must do the same.

## 2. Stripe

1. Use a test account. The app doesn't accept a live key.
2. Add a webhook to `https://your-address/api/stripe/webhook` with these events:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`
   - `checkout.session.expired`
   - `refund.created`
   - `refund.updated`
   - `refund.failed`
3. Copy its signing secret to `STRIPE_WEBHOOK_SECRET`.

To test payments on your own computer, install the Stripe CLI and run:

```bash
stripe listen --forward-to localhost:3000/api/stripe/webhook
```

It shows a signing secret to use in `.env.local`. Pay with the test card 4242 4242 4242 4242, any future date and any code.

## 3. Gmail (optional)

Turn on 2-Step Verification for the Google account, then make an app password at myaccount.google.com/apppasswords. Without it the app works, but sends no emails of its own.

## 4. Vercel

1. Import the repository. `vercel.json` already sets the region and one daily call to `/api/emails`.
2. Add the environment variables from the [README](../README.md#environment-variables).
3. Deploy again after changing a variable.
