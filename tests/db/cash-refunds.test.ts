import { randomUUID } from "node:crypto";
import Stripe from "stripe";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST } from "@/app/api/stripe/webhook/route";
import { sendCashRefund } from "@/lib/cash-refunds";
import { getPayments } from "@/lib/payments";
import type { CashRefund } from "@/lib/refunds";
import { aed } from "../rules";
import { expectHistoryAddsUp, history, hold, newPerson, parts, placeStory, pool, rows, topUp, type Person } from "./helpers";

// Next.js runs this after the answer. Emails have their own tests.
vi.mock("next/server", () => ({ after: vi.fn() }));

// A made-up Stripe. The real one is never contacted.
const stripe = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn(), retrieve: vi.fn() }));
vi.mock("@/lib/payments", async (original) => {
  const { getPayments } = await original<typeof import("@/lib/payments")>();
  return {
    getPayments: () => {
      const payments = getPayments()!;
      Object.assign(payments.stripe.refunds, stripe);
      return payments;
    },
  };
});

let admin: Person;
beforeAll(async () => { admin = await newPerson("admin"); });
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  stripe.create.mockReset().mockImplementation(async () => ({ id: `re_${randomUUID()}`, status: "succeeded" }));
  stripe.list.mockReset().mockImplementation(async function* () {});
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => pool.end());

async function askForRefund(client: Person, priceFils: number) {
  const story = await placeStory(client, admin, priceFils, "not_published");
  await rows("select public.choose_after_not_published($1, $2, 'refund')", [client.id, story]);
  const [{ id }] = await rows<{ id: string }>("select id from public.refund_requests where story_id = $1", [story]);
  return id;
}
const lines = (request: string) => rows<{ paid_fils: number; vat_fils: number; bonus_fils: number }>(
  "select paid_fils, vat_fils, bonus_fils from private.refund_lines($1)", [request],
);
async function approve(request: string, { by = admin, total }: { by?: Person; total?: number } = {}) {
  const expected = total ?? (await lines(request)).reduce((sum, line) => sum + line.paid_fils + line.vat_fils, 0);
  return rows<CashRefund>("select * from public.approve_refund($1, $2, 'Agreed', $3)", [by.id, request, expected]);
}
const send = (refund: CashRefund, isRetry = false) => sendCashRefund(getPayments()!, refund, { isRetry });
const statusOf = async (request: string) =>
  (await rows<{ status: string }>("select status from public.refund_requests where id = $1", [request]))[0].status;
const types = async (client: Person) => (await history(client)).slice(-2).map((entry) => entry.type);

test("pays back unused paid credit plus its VAT, and removes the unused bonus", async () => {
  const client = await newPerson();
  await topUp(client, aed(25_000));
  const request = await askForRefund(client, aed(4_000));
  const [refund] = await approve(request);
  expect(refund).toMatchObject({
    paid_fils: aed(4_000), vat_fils: aed(200), total_fils: aed(4_200), bonus_removed_fils: aed(2_000), status: "processing",
  });
  // Set aside before Stripe is asked.
  expect(await parts(client)).toEqual([[aed(21_000), aed(4_000)], [0, aed(2_000)]]);
  expect(await send(refund)).toBe("paid");
  expect(stripe.create).toHaveBeenCalledWith(
    { payment_intent: refund.stripe_payment_intent_id, amount: aed(4_200), metadata: { cash_refund_id: refund.id } },
    { idempotencyKey: `cash-refund-${refund.id}` },
  );
  expect(await parts(client)).toEqual([[aed(21_000), 0], [0, 0]]);
  expect((await history(client)).at(-1)).toMatchObject({ type: "cash_refund", paid_fils: aed(4_000), bonus_fils: aed(2_000) });
  await expect(approve(request, { total: aed(4_200) })).rejects.toThrow("already_handled");
  await expectHistoryAddsUp(client);
});

test("approving twice at once sets credit aside once", async () => {
  const client = await newPerson();
  await topUp(client, aed(10_000));
  const request = await askForRefund(client, aed(4_000));
  const results = await Promise.allSettled([1, 2, 3].map(() => approve(request, { total: aed(4_200) })));
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(await parts(client)).toEqual([[aed(6_000), aed(4_000)]]);
});

describe("never pays out", () => {
  test("bonus, credit on hold, or credit spent since", async () => {
    const client = await newPerson();
    await topUp(client, aed(25_000));
    // 26,000 = 25,000 paid and 1,000 bonus.
    const request = await askForRefund(client, aed(26_000));
    expect(await lines(request)).toEqual([{ paid_fils: aed(25_000), vat_fils: aed(1_250), bonus_fils: aed(2_000) }]);
    await hold(client, aed(20_000));
    expect(await lines(request)).toEqual([{ paid_fils: aed(5_000), vat_fils: aed(250), bonus_fils: aed(2_000) }]);
    await expect(approve(request, { total: aed(26_250) })).rejects.toThrow("amount_changed");
    await hold(client, aed(5_000));
    expect(await lines(request)).toEqual([]);
    await expect(approve(request)).rejects.toThrow("nothing_to_refund");
    expect(await statusOf(request)).toBe("open");
  });

  test("credit an admin added, or expired credit", async () => {
    const client = await newPerson();
    await topUp(client, aed(10_000));
    await rows("select public.adjust_credit($1, gen_random_uuid(), $2, 'add', $3, $4, 'Gift')", [admin.id, client.companyId, aed(5_000), aed(10_000)]);
    const request = await askForRefund(client, aed(12_000));
    expect(await lines(request)).toEqual([{ paid_fils: aed(10_000), vat_fils: aed(500), bonus_fils: 0 }]);
    await rows("update public.credit_parts set expires_at = now() where company_id = $1", [client.companyId]);
    expect(await lines(request)).toEqual([]);
  });

  test("the same VAT twice when one top-up is refunded in odd pieces", async () => {
    const client = await newPerson();
    const topup = await topUp(client, aed(10_000));
    let total = 0;
    for (const amount of [333_333, 333_333, 333_334]) {
      const request = await askForRefund(client, amount);
      const refunds = await approve(request);
      for (const refund of refunds) { await send(refund); total += refund.total_fils; }
    }
    expect(total).toBeLessThanOrEqual(topup.total_fils);
    // The third story had the 5% discount, so a little credit is left.
    const left = (await parts(client))[0][0];
    expect(total).toBe(topup.total_fils - left - Math.round(left * 0.05));
  });
});

describe("when Stripe", () => {
  async function approved() {
    const client = await newPerson();
    await topUp(client, aed(25_000));
    const request = await askForRefund(client, aed(4_000));
    const before = await parts(client);
    const [refund] = await approve(request);
    return { client, request, refund, before };
  }

  test("refuses, the credit comes back and the request opens again", async () => {
    const { client, request, refund, before } = await approved();
    stripe.create.mockRejectedValue(new Stripe.errors.StripeInvalidRequestError({ message: "no", type: "invalid_request_error" }));
    expect(await send(refund)).toBe("failed");
    expect(await parts(client)).toEqual(before);
    expect(await statusOf(request)).toBe("open");
    expect(await types(client)).toEqual(["hold", "release"]);
    // It can be tried again as a new refund.
    stripe.create.mockResolvedValue({ id: "re_" + randomUUID(), status: "succeeded" });
    const [second] = await approve(request);
    expect(second.id).not.toBe(refund.id);
    expect(await send(second)).toBe("paid");
    await expectHistoryAddsUp(client);
  });

  test("doesn't answer, the credit stays set aside and a retry finds the first refund", async () => {
    const { client, request, refund } = await approved();
    stripe.create.mockRejectedValue(new Stripe.errors.StripeConnectionError({ message: "timeout", type: "api_error" }));
    expect(await send(refund)).toBe("processing");
    expect((await parts(client))[0]).toEqual([aed(21_000), aed(4_000)]);
    expect(await statusOf(request)).toBe("approved");
    stripe.create.mockClear();
    stripe.list.mockImplementation(async function* () {
      yield { id: "re_other", status: "succeeded", metadata: {} };
      yield { id: `re_${refund.id}`, status: "succeeded", metadata: { cash_refund_id: refund.id } };
    });
    expect(await send(refund, true)).toBe("paid");
    expect(stripe.create).not.toHaveBeenCalled();
    expect((await parts(client))[0]).toEqual([aed(21_000), 0]);
  });

  async function webhook(refund: CashRefund, status: string, type = "refund.updated") {
    stripe.retrieve.mockReset().mockResolvedValue({ id: `re_${refund.id}`, status });
    const payload = JSON.stringify({
      id: `evt_${randomUUID()}`, object: "event", type, livemode: false,
      data: { object: { id: `re_${refund.id}`, object: "refund", metadata: { cash_refund_id: refund.id } } },
    });
    const signature = new Stripe("sk_test_x").webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET! });
    return (await POST(new Request("http://localhost/api/stripe/webhook", {
      method: "POST", body: payload, headers: { "stripe-signature": signature },
    }))).status;
  }

  test("answers later, the webhook settles it once", async () => {
    const { client, refund } = await approved();
    stripe.create.mockResolvedValue({ id: `re_${refund.id}`, status: "pending" });
    expect(await send(refund)).toBe("processing");
    expect(await webhook(refund, "succeeded")).toBe(200);
    expect(await webhook(refund, "succeeded")).toBe(200);
    expect((await history(client)).filter((entry) => entry.type === "cash_refund")).toHaveLength(1);
    await expectHistoryAddsUp(client);
  });

  test("fails after saying it was paid, the credit still comes back once", async () => {
    const { client, request, refund, before } = await approved();
    stripe.create.mockResolvedValue({ id: `re_${refund.id}`, status: "succeeded" });
    expect(await send(refund)).toBe("paid");
    expect(await webhook(refund, "failed", "refund.failed")).toBe(200);
    expect(await webhook(refund, "failed", "refund.failed")).toBe(200);
    expect(await parts(client)).toEqual(before);
    expect(await statusOf(request)).toBe("open");
    expect(await types(client)).toEqual(["cash_refund", "cash_refund_returned"]);
    await expectHistoryAddsUp(client);
  });
});

test("credit from two top-ups is sent back to both payments, and one can fail alone", async () => {
  const client = await newPerson();
  await topUp(client, aed(10_000));
  await topUp(client, aed(10_000));
  const request = await askForRefund(client, aed(12_000));
  const refunds = await approve(request);
  expect(refunds.map((refund) => refund.paid_fils)).toEqual([aed(10_000), aed(2_000)]);
  expect(await send(refunds[0])).toBe("paid");
  stripe.create.mockRejectedValue(new Stripe.errors.StripeInvalidRequestError({ message: "no", type: "invalid_request_error" }));
  expect(await send(refunds[1])).toBe("failed");
  expect(await parts(client)).toEqual([[0, 0], [aed(10_000), 0]]);
  // Only the failed part is still open.
  expect(await lines(request)).toEqual([{ paid_fils: aed(2_000), vat_fils: aed(100), bonus_fils: 0 }]);
});

test("declining needs a reason and an admin, and moves nothing", async () => {
  const client = await newPerson();
  await topUp(client, aed(10_000));
  const request = await askForRefund(client, aed(4_000));
  const decline = (by: Person, note: string) => rows("select public.decline_refund($1, $2, $3)", [by.id, request, note]);
  await expect(decline(client, "x")).rejects.toThrow("admin_only");
  await expect(approve(request, { by: client })).rejects.toThrow("admin_only");
  await expect(decline(admin, " ")).rejects.toThrow("reason_required");
  await decline(admin, "Please use it for another story");
  await expect(decline(admin, "again")).rejects.toThrow("already_handled");
  expect(await statusOf(request)).toBe("declined");
  expect(await parts(client)).toEqual([[aed(10_000), 0]]);
});

test("overview totals match the balances, from the history alone", async () => {
  const client = await newPerson();
  await topUp(client, aed(25_000));
  await placeStory(client, admin, aed(3_000), "live");
  const [refund] = await approve(await askForRefund(client, aed(4_000)));
  await send(refund);
  // One statement, so other tests running now can't come in between.
  const [o] = await rows<Record<string, number>>(
    `select o.*, p.* from private.overview() o, (
       select sum(held_fils) as held, sum(available_fils + held_fils) filter (where kind = 'paid') as paid,
         sum(available_fils + held_fils) filter (where kind = 'bonus') as bonus from public.credit_parts) p`,
  );
  expect([o.held_fils, o.owed_paid_fils, o.owed_bonus_fils]).toEqual([o.held, o.paid, o.bonus]);
  expect(
    o.loaded_paid_fils + o.loaded_bonus_fils + o.added_fils - o.removed_fils - o.used_paid_fils -
      o.used_bonus_fils - o.expired_fils - o.cash_paid_fils - o.cash_bonus_fils +
      o.referral_fils - o.referral_removed_fils,
  ).toBe(o.owed_paid_fils + o.owed_bonus_fils);
  expect(o.cash_paid_fils).toBeGreaterThanOrEqual(aed(4_000));
});
