import { randomUUID } from "node:crypto";
import Stripe from "stripe";
import { afterAll, expect, test, vi } from "vitest";
import { POST } from "@/app/api/stripe/webhook/route";
import { aed } from "../rules";
import { history, newPerson, parts, pool, rows, startTopup } from "./helpers";

// Next.js runs this after the answer. Emails have their own tests.
vi.mock("next/server", () => ({ after: vi.fn() }));

afterAll(() => pool.end());

type Topup = Awaited<ReturnType<typeof startTopup>>;

/** Calls the real webhook with a message signed the way Stripe signs it. */
async function send(
  type: string,
  topup: Topup | null,
  { session = {}, livemode = false, secret = process.env.STRIPE_WEBHOOK_SECRET! } = {},
) {
  const payload = JSON.stringify({
    id: `evt_${randomUUID()}`, object: "event", type, livemode,
    data: {
      object: {
        id: topup?.sessionId, object: "checkout.session", payment_status: "paid",
        amount_total: topup?.total_fils, currency: "aed", payment_intent: `pi_${topup?.id}`,
        metadata: topup ? { topup_id: topup.id } : {}, ...session,
      },
    },
  });
  const signature = new Stripe("sk_test_x").webhooks.generateTestHeaderString({ payload, secret });
  const response = await POST(
    new Request("http://localhost/api/stripe/webhook", {
      method: "POST", body: payload, headers: { "stripe-signature": signature },
    }),
  );
  return response.status;
}

const status = async (topup: Topup) =>
  (await rows<{ status: string }>("select status from public.topups where id = $1", [topup.id]))[0].status;

const DONE = "checkout.session.completed";

test("the same payment sent twice adds credit once", async () => {
  const client = await newPerson();
  const topup = await startTopup(client, aed(25_000));
  expect(await send(DONE, topup)).toBe(200);
  expect(await send(DONE, topup)).toBe(200);
  expect(await send("checkout.session.async_payment_succeeded", topup)).toBe(200);
  expect(await status(topup)).toBe("paid");
  expect(await parts(client)).toEqual([[aed(25_000), 0], [aed(2_000), 0]]);
  expect(await history(client)).toHaveLength(1);
});

test("a message Stripe didn't sign, or a live one, adds nothing", async () => {
  const client = await newPerson();
  const topup = await startTopup(client, aed(25_000));
  expect(await send(DONE, topup, { secret: "whsec_wrong" })).toBe(400);
  expect(await send(DONE, topup, { livemode: true })).toBe(400);
  expect(await parts(client)).toEqual([]);
});

test("a slow payment adds credit only when the money arrives", async () => {
  const client = await newPerson();
  const topup = await startTopup(client, aed(10_000));
  await send(DONE, topup, { session: { payment_status: "unpaid" } });
  expect(await status(topup)).toBe("processing");
  expect(await parts(client)).toEqual([]);
  await send("checkout.session.async_payment_succeeded", topup);
  expect(await status(topup)).toBe("paid");
  expect(await parts(client)).toEqual([[aed(10_000), 0]]);
  // Late, out-of-order messages change nothing.
  await send(DONE, topup, { session: { payment_status: "unpaid" } });
  await send("checkout.session.async_payment_failed", topup);
  await send("checkout.session.expired", topup);
  expect(await status(topup)).toBe("paid");
});

test("failed and abandoned payments add nothing", async () => {
  const client = await newPerson();
  const failed = await startTopup(client, aed(10_000));
  await send(DONE, failed, { session: { payment_status: "unpaid" } });
  await send("checkout.session.async_payment_failed", failed, { session: { payment_status: "unpaid" } });
  expect(await status(failed)).toBe("failed");
  const left = await startTopup(client, aed(10_000));
  await send("checkout.session.expired", left, { session: { payment_status: "unpaid" } });
  expect(await status(left)).toBe("cancelled");
  expect(await parts(client)).toEqual([]);
});

test("a wrong amount or currency is an error and adds nothing", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const client = await newPerson();
  const topup = await startTopup(client, aed(10_000));
  expect(await send(DONE, topup, { session: { amount_total: 100 } })).toBe(500);
  expect(await send(DONE, topup, { session: { currency: "usd" } })).toBe(500);
  expect(await parts(client)).toEqual([]);
  log.mockRestore();
});

test("payments that aren't top-ups are ignored", async () => {
  expect(await send(DONE, null)).toBe(200);
  expect(await send("customer.created", null)).toBe(200);
});
