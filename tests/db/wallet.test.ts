import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, test } from "vitest";
import { quoteTopup } from "@/lib/money";
import { aed, RULES } from "../rules";
import {
  expectHistoryAddsUp, history, hold, newPerson, parts, payTopup, pool, rows, startTopup, topUp,
} from "./helpers";

afterAll(() => pool.end());

const release = (id: string) => rows("select public.release_hold($1, null)", [id]);
const deduct = (id: string) => rows("select public.deduct_hold($1, null)", [id]);
const refund = (id: string, reason: string | null, admin: string) =>
  rows("select public.refund_deduction($1, $2, $3)", [id, reason, admin]);
const passExpiry = (companyId: string) =>
  rows("update public.credit_parts set expires_at = now() - interval '1 day' where company_id = $1", [companyId]);

test("the starting rules match CLAUDE.md and the app's own maths", async () => {
  // As JSON, which is how the app gets it.
  const [{ rules }] = await rows("select to_jsonb(s) as rules from public.settings s");
  expect(rules).toMatchObject({
    ...RULES,
    package_amounts_fils: [aed(10_000), aed(25_000), aed(50_000)],
    credit_valid_months: 12,
    expiry_warning_days: 30,
    returned_credit_days: 30,
    low_balance_fils: aed(5_000),
    volume_discount_bps: 500,
    volume_discount_from_placement: 3,
    volume_discount_window_days: 30,
    max_discount_bps: 1000,
    silver_from_fils: aed(10_000),
    gold_from_fils: aed(30_000),
    platinum_from_fils: aed(75_000),
    tier_nudge_fils: aed(3_000),
  });
});

describe("top-ups", () => {
  test("25,000 costs 26,250 and gives 27,000 credit", async () => {
    const client = await newPerson();
    const topup = await topUp(client, aed(25_000));
    expect(topup).toMatchObject({ total_fils: aed(26_250), press_releases: 2, bios: 2 });
    expect(await parts(client)).toEqual([[aed(25_000), 0], [aed(2_000), 0]]);
    const [entry] = await history(client);
    expect(entry).toMatchObject({ type: "topup", amount_fils: aed(27_000), ready_after_fils: aed(27_000) });
  });

  test("10,000 gives no bonus and 50,000 gives 5,000", async () => {
    const client = await newPerson();
    await topUp(client, aed(10_000));
    expect(await parts(client)).toEqual([[aed(10_000), 0]]);
    const other = await newPerson();
    await topUp(other, aed(50_000));
    expect(await parts(other)).toEqual([[aed(50_000), 0], [aed(5_000), 0]]);
  });

  test("the database and the page always work out the same amounts", async () => {
    const client = await newPerson();
    for (const fils of [1_000_000, 1_000_009, 2_499_999, 2_500_001, 3_333_333, 4_999_999, 5_000_013, 50_000_000]) {
      const quote = quoteTopup(fils, RULES);
      expect(await startTopup(client, fils)).toMatchObject({
        credit_fils: quote.creditFils, bonus_fils: quote.bonusFils, vat_fils: quote.vatFils,
        total_fils: quote.totalFils, press_releases: quote.pressReleases, bios: quote.bios,
      });
    }
  });

  test("the first must be 10,000 or more, later ones 1,000", async () => {
    const client = await newPerson();
    await expect(startTopup(client, aed(9_999))).rejects.toThrow("below_first_minimum");
    await startTopup(client, aed(10_000)); // Started but not paid, so it doesn't count.
    await expect(startTopup(client, aed(1_000))).rejects.toThrow("below_first_minimum");
    await topUp(client, aed(10_000));
    await topUp(client, aed(1_000));
    await expect(startTopup(client, aed(999))).rejects.toThrow("below_minimum");
    await expect(startTopup(client, aed(500_001))).rejects.toThrow("above_maximum");
  });

  test("a changed total, a wrong payment or an admin is refused", async () => {
    const client = await newPerson();
    await expect(
      rows("select public.start_topup($1, $2, $3)", [client.id, aed(25_000), aed(25_000)]),
    ).rejects.toThrow("price_changed");
    const admin = await newPerson("admin");
    await expect(startTopup(admin, aed(25_000))).rejects.toThrow("not_a_client");

    const topup = await startTopup(client, aed(25_000));
    await expect(payTopup({ ...topup, total_fils: 1 })).rejects.toThrow("wrong_amount");
    await expect(payTopup({ ...topup, sessionId: "cs_other" })).rejects.toThrow("wrong_checkout");
    expect(await parts(client)).toEqual([]);
  });

  test("the same payment many times at once adds credit once", async () => {
    const client = await newPerson();
    const topup = await startTopup(client, aed(25_000));
    const results = await Promise.all(Array.from({ length: 8 }, () => payTopup(topup)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await parts(client)).toEqual([[aed(25_000), 0], [aed(2_000), 0]]);
    expect(await history(client)).toHaveLength(1);
  });

  test("credit lasts 12 months", async () => {
    const client = await newPerson();
    await topUp(client, aed(10_000));
    const [part] = await rows(
      "select expires_at = created_at + interval '12 months' as ok from public.credit_parts where company_id = $1",
      [client.companyId],
    );
    expect(part.ok).toBe(true);
  });
});

describe("holds", () => {
  test("take the oldest top-up first, and paid before bonus", async () => {
    const client = await newPerson();
    await topUp(client, aed(25_000));
    await topUp(client, aed(10_000));
    await hold(client, aed(30_000));
    expect(await parts(client)).toEqual([
      [0, aed(25_000)],
      [0, aed(2_000)],
      [aed(7_000), aed(3_000)],
    ]);
    await expectHistoryAddsUp(client);
  });

  test("release returns credit to the same paid and bonus parts", async () => {
    const client = await newPerson();
    await topUp(client, aed(25_000));
    const id = await hold(client, aed(26_000));
    expect(await parts(client)).toEqual([[0, aed(25_000)], [aed(1_000), aed(1_000)]]);
    await release(id);
    expect(await parts(client)).toEqual([[aed(25_000), 0], [aed(2_000), 0]]);
    await expect(release(id)).rejects.toThrow("hold_not_held");
    await expect(deduct(id)).rejects.toThrow("hold_not_held");
    await expectHistoryAddsUp(client);
  });

  test("deduct charges once, and refund returns it to the same parts once", async () => {
    const client = await newPerson();
    const admin = await newPerson("admin");
    await topUp(client, aed(25_000));
    const id = await hold(client, aed(26_000));
    await expect(refund(id, "Too early", admin.id)).rejects.toThrow("hold_not_deducted");
    await deduct(id);
    expect(await parts(client)).toEqual([[0, 0], [aed(1_000), 0]]);
    await expect(deduct(id)).rejects.toThrow("hold_not_held");
    await expect(release(id)).rejects.toThrow("hold_not_held");

    await expect(refund(id, "Because", client.id)).rejects.toThrow("admin_only");
    await expect(refund(id, "  ", admin.id)).rejects.toThrow("reason_required");
    await expect(refund(id, null, admin.id)).rejects.toThrow("reason_required");
    await refund(id, "Story taken down", admin.id);
    expect(await parts(client)).toEqual([[aed(25_000), 0], [aed(2_000), 0]]);
    await expect(refund(id, "Again", admin.id)).rejects.toThrow("hold_not_deducted");

    expect((await history(client)).at(-1)).toMatchObject({
      type: "refund", paid_fils: aed(25_000), bonus_fils: aed(1_000), reason: "Story taken down",
    });
    await expectHistoryAddsUp(client);
  });

  test("not enough credit is refused with the exact shortfall", async () => {
    const client = await newPerson();
    await topUp(client, aed(10_000));
    await expect(hold(client, aed(10_000) + 1)).rejects.toMatchObject({
      message: "not_enough_credit", detail: "shortfall_fils=1",
    });
    for (const bad of [0, -1]) await expect(hold(client, bad)).rejects.toThrow("invalid_amount");
    expect(await parts(client)).toEqual([[aed(10_000), 0]]);
    expect(await history(client)).toHaveLength(1);
  });

  test("two holds at the same time can't overspend", async () => {
    const client = await newPerson();
    await topUp(client, aed(10_000));
    const [first, second] = await Promise.all([pool.connect(), pool.connect()]);
    try {
      const sql = "select public.hold_credit($1, $2, 'Race', $3)";
      const values = [client.companyId, aed(6_000), client.id];
      await first.query("begin");
      await first.query(sql, values);
      // The second one starts while the first isn't finished, so it has to wait.
      let finished = false;
      const waiting = second.query(sql, values).then(() => "held", (error: Error) => error.message)
        .finally(() => { finished = true; });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(finished).toBe(false);
      await first.query("commit");
      expect(await waiting).toBe("not_enough_credit");
    } finally {
      first.release();
      second.release();
    }
    expect(await parts(client)).toEqual([[aed(4_000), aed(6_000)]]);
  });

  test("many changes at once keep the wallet and its history right", async () => {
    const client = await newPerson();
    await topUp(client, aed(25_000));
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => hold(client, aed(5_000))));
    const held = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    expect(held).toHaveLength(5);
    // Everyone tries to both release and charge every hold. One wins each time.
    const moves = await Promise.allSettled(held.flatMap((id) => [release(id), deduct(id)]));
    expect(moves.filter((move) => move.status === "fulfilled")).toHaveLength(5);
    expect((await parts(client)).every(([, onHold]) => onHold === 0)).toBe(true);
    await expectHistoryAddsUp(client);
  });
});

describe("expiry", () => {
  test("removes only what isn't held, once, and it can't be spent", async () => {
    const client = await newPerson();
    await topUp(client, aed(25_000));
    await hold(client, aed(5_000));
    await passExpiry(client.companyId);
    await expect(hold(client, 1)).rejects.toThrow("not_enough_credit");
    await rows("select public.expire_credit()");
    await rows("select public.expire_credit()");
    expect(await parts(client)).toEqual([[0, aed(5_000)], [0, 0]]);
    const entries = (await history(client)).filter((entry) => entry.type === "expire");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ paid_fils: aed(20_000), bonus_fils: aed(2_000) });
    await expectHistoryAddsUp(client);
  });

  test.each(["release", "refund"])("credit that expired meanwhile gets 30 more days on %s", async (how) => {
    const client = await newPerson();
    const admin = await newPerson("admin");
    await topUp(client, aed(25_000));
    const id = await hold(client, aed(5_000));
    if (how === "refund") await deduct(id);
    await passExpiry(client.companyId);
    await (how === "refund" ? refund(id, "Taken down", admin.id) : release(id));
    // Only the returned 5,000 comes back. The rest had already expired.
    expect(await parts(client)).toEqual([[aed(5_000), 0], [0, 0]]);
    const [part] = await rows(
      `select expires_at between now() + interval '29 days 23 hours' and now() + interval '30 days' as ok
       from public.credit_parts where company_id = $1 and kind = 'paid'`,
      [client.companyId],
    );
    expect(part.ok).toBe(true);
    await expectHistoryAddsUp(client);
  });

  test("credit that hasn't expired keeps its date when returned", async () => {
    const client = await newPerson();
    await topUp(client, aed(10_000));
    await release(await hold(client, aed(5_000)));
    const [part] = await rows(
      "select expires_at = created_at + interval '12 months' as ok from public.credit_parts where company_id = $1",
      [client.companyId],
    );
    expect(part.ok).toBe(true);
  });
});

test("the history can't be edited or deleted, even by the database owner", async () => {
  const client = await newPerson();
  await topUp(client, aed(10_000));
  for (const sql of [
    "update public.transactions set paid_fils = 1",
    "delete from public.transactions",
    "truncate public.transactions cascade",
  ])
    await expect(rows(sql)).rejects.toThrow("transaction_history_is_permanent");
});

test("balances can't be pushed below zero or above what was bought", async () => {
  const client = await newPerson();
  await topUp(client, aed(10_000));
  for (const change of ["available_fils = -1", "held_fils = -1", "held_fils = 1"])
    await expect(
      rows(`update public.credit_parts set ${change} where company_id = $1`, [client.companyId]),
    ).rejects.toThrow("check constraint");
  await expect(release(randomUUID())).rejects.toThrow("hold_not_found");
});
