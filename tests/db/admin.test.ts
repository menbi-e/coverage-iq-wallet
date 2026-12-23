import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { aed } from "../rules";
import { expectHistoryAddsUp, history, hold, newPerson, parts, placeStory, pool, rows, topUp, type Person } from "./helpers";

let admin: Person;
beforeAll(async () => { admin = await newPerson("admin"); });
afterAll(() => pool.end());

async function clientWith(...topups: number[]) {
  const client = await newPerson();
  for (const amount of topups) await topUp(client, aed(amount));
  return client;
}
const ready = async (client: Person) => (await parts(client)).reduce((sum, [available]) => sum + available, 0);
const lastLog = async (client: Person) =>
  (await rows("select * from public.audit_log where company_id = $1 order by id desc limit 1", [client.companyId]))[0];
const succeeded = (results: PromiseSettledResult<unknown>[]) =>
  results.filter((result) => result.status === "fulfilled").length;

describe("refunding a live story", () => {
  const refund = (story: string, amount: number, left: number, { id = randomUUID() as string, by = admin, reason = "Wrong photo" } = {}) =>
    rows("select public.refund_story($1, $2, $3, $4, $5, $6)", [by.id, id, story, amount, left, reason]);
  const refunded = async (story: string) =>
    (await rows<{ refunded_fils: number }>("select refunded_fils from public.stories where id = $1", [story]))[0].refunded_fils;

  test("in full returns the exact paid and bonus parts, once", async () => {
    const client = await clientWith(25_000);
    const before = await parts(client);
    const story = await placeStory(client, admin, aed(26_000), "live");
    expect(await parts(client)).toEqual([[0, 0], [aed(1_000), 0]]);
    const results = await Promise.allSettled([1, 2, 3].map(() => refund(story, aed(26_000), aed(26_000))));
    expect(succeeded(results)).toBe(1);
    expect(await parts(client)).toEqual(before);
    expect((await history(client)).at(-1)).toMatchObject({
      type: "refund", paid_fils: aed(25_000), bonus_fils: aed(1_000), reason: "Wrong photo",
    });
    await expect(refund(story, 1, 0)).rejects.toThrow("more_than_charged");
    await expectHistoryAddsUp(client);
  });

  test("in parts is shared between paid and bonus, and never goes over the charge", async () => {
    const client = await clientWith(25_000, 25_000);
    const before = await parts(client);
    const story = await placeStory(client, admin, aed(30_001) + 7, "live");
    let left = aed(30_001) + 7;
    for (const amount of [1, 333, aed(1_000) + 1, aed(12_345)]) {
      await refund(story, amount, left);
      left -= amount;
      expect(await refunded(story)).toBe(aed(30_001) + 7 - left);
    }
    await expect(refund(story, left + 1, left)).rejects.toThrow("more_than_charged");
    await expect(refund(story, 0, left)).rejects.toThrow("more_than_charged");
    await refund(story, left, left);
    expect(await parts(client)).toEqual(before);
    await expectHistoryAddsUp(client);
  });

  test("the same form sent twice, or two admins at once, refunds a part once", async () => {
    const client = await clientWith(10_000);
    const story = await placeStory(client, admin, aed(4_000), "live");
    const id = randomUUID();
    await Promise.all([1, 2, 3].map(() => refund(story, aed(1_000), aed(4_000), { id })));
    expect(await refunded(story)).toBe(aed(1_000));
    const results = await Promise.allSettled([1, 2].map(() => refund(story, aed(500), aed(3_000))));
    expect(succeeded(results)).toBe(1);
    expect(await refunded(story)).toBe(aed(1_500));
  });

  test("needs a live story, a reason and an admin", async () => {
    const client = await clientWith(10_000);
    const live = await placeStory(client, admin, aed(1_000), "live");
    const waiting = await placeStory(client, admin, aed(1_000), "requested");
    await expect(refund(waiting, aed(100), aed(1_000))).rejects.toThrow("not_live");
    await expect(refund(live, aed(100), aed(1_000), { reason: " " })).rejects.toThrow("reason_required");
    await expect(refund(live, aed(100), aed(1_000), { by: client })).rejects.toThrow("admin_only");
  });

  test("gives expired credit 30 more days, and lowers the net spend", async () => {
    const client = await clientWith(10_000);
    const story = await placeStory(client, admin, aed(10_000), "live");
    await rows("update public.credit_parts set expires_at = now() - interval '1 day' where company_id = $1", [client.companyId]);
    await refund(story, aed(4_000), aed(10_000));
    expect(await ready(client)).toBe(aed(4_000));
    const [{ days, spend }] = await rows<{ days: number; spend: number }>(
      `select (select round(extract(epoch from min(expires_at) - now()) / 86400)::int from public.credit_parts where company_id = $1) as days,
        sum(case type when 'deduct' then amount_fils when 'refund' then -amount_fils else 0 end) as spend
       from public.transactions where company_id = $1`, [client.companyId],
    );
    expect([days, spend]).toEqual([30, aed(6_000)]);
    expect(await lastLog(client)).toMatchObject({
      action: "story_refunded", actor_id: admin.id, reason: "Wrong photo",
      before: { ready_fils: 0, refunded_fils: 0 }, after: { ready_fils: aed(4_000), refunded_fils: aed(4_000) },
    });
  });
});

describe("manual adjustments", () => {
  const adjust = async (
    client: Person, direction: string, amount: number,
    { id = randomUUID() as string, by = admin, reason = "Goodwill", expected }: { id?: string; by?: Person; reason?: string; expected?: number } = {},
  ) => rows("select public.adjust_credit($1, $2, $3, $4, $5, $6, $7)",
    [by.id, id, client.companyId, direction, amount, expected ?? (await ready(client)), reason]);

  test("added credit is bonus, once per form, and doesn't count as a first top-up", async () => {
    const client = await newPerson();
    const id = randomUUID();
    await Promise.all([1, 2, 3].map(() => adjust(client, "add", aed(500), { id, expected: 0 })));
    expect((await history(client)).map((entry) => [entry.type, entry.paid_fils, entry.bonus_fils])).toEqual([
      ["adjust_add", 0, aed(500)],
    ]);
    // Still a first top-up, with the first minimum.
    await expect(rows("select public.start_topup($1, $2, $3)", [client.id, aed(1_000), aed(1_050)])).rejects.toThrow("below_first_minimum");
    await topUp(client, aed(10_000));
    await expectHistoryAddsUp(client);
  });

  test("removing never touches credit on hold", async () => {
    const client = await clientWith(10_000);
    await hold(client, aed(7_000));
    await expect(adjust(client, "remove", aed(3_000) + 1)).rejects.toThrow("not_enough_ready");
    await adjust(client, "remove", aed(3_000));
    expect(await parts(client)).toEqual([[0, aed(7_000)]]);
    await expect(adjust(client, "remove", 1)).rejects.toThrow("not_enough_ready");
    await expectHistoryAddsUp(client);
  });

  test("removing takes bonus before paid credit", async () => {
    const client = await clientWith(25_000);
    await adjust(client, "remove", aed(2_500));
    expect(await parts(client)).toEqual([[aed(24_500), 0], [0, 0]]);
    expect((await history(client)).at(-1)).toMatchObject({ paid_fils: aed(500), bonus_fils: aed(2_000) });
  });

  test("removing takes back what an admin added before bonus from a top-up", async () => {
    const client = await clientWith(25_000);
    await adjust(client, "add", aed(500));
    await adjust(client, "remove", aed(600));
    expect(await parts(client)).toEqual([[aed(25_000), 0], [aed(1_900), 0], [0, 0]]);
  });

  test("removing and holding at the same time can't go below zero", async () => {
    const client = await clientWith(10_000);
    const results = await Promise.allSettled([adjust(client, "remove", aed(8_000), { expected: aed(10_000) }), hold(client, aed(8_000))]);
    expect(succeeded(results)).toBe(1);
    await expectHistoryAddsUp(client);
  });

  test("needs a reason, an admin, a real client and a sensible amount", async () => {
    const client = await clientWith(10_000);
    await expect(adjust(client, "add", aed(1), { reason: "" })).rejects.toThrow("reason_required");
    await expect(adjust(client, "add", aed(1), { by: client })).rejects.toThrow("admin_only");
    await expect(adjust(admin, "add", aed(1))).rejects.toThrow("company_not_found");
    for (const amount of [0, -5, aed(500_001)]) await expect(adjust(client, "add", amount)).rejects.toThrow("invalid_amount");
  });

  test("added credit expires like other credit", async () => {
    const client = await clientWith(10_000);
    await adjust(client, "add", aed(500));
    await rows("update public.credit_parts set expires_at = now() - interval '1 day' where company_id = $1", [client.companyId]);
    await rows("select public.expire_credit()");
    expect((await history(client)).filter((entry) => entry.type === "expire")).toHaveLength(2);
    expect(await ready(client)).toBe(0);
    await expectHistoryAddsUp(client);
  });
});

describe("logging a placement", () => {
  type Options = { id?: string; price?: number; reason?: string | null; status?: string; url?: string | null; expected?: number; by?: Person; included?: string };
  const log = (client: Person, options: Options = {}) => {
    const price = options.price ?? aed(2_000);
    return rows(
      `select public.log_story($1, $2, $3, (select id from public.publications where name = 'Lovin Dubai'),
        'Launch', 'About it', $4, $5, $6, $7, $8, $9)`,
      [(options.by ?? admin).id, options.id ?? randomUUID(), client.companyId, options.included ?? null, price,
        options.reason ?? null, options.status ?? "requested", options.url ?? null, options.expected ?? price],
    );
  };
  const notices = async (client: Person) => (await rows<{ kind: string; amount_fils: number }>(
    "select kind, amount_fils from public.notifications where company_id = $1 order by id", [client.companyId],
  )).map((notice) => [notice.kind, notice.amount_fils]);

  test("holds credit, or charges it when live, and tells the client", async () => {
    const client = await clientWith(10_000);
    const id = randomUUID();
    await Promise.all([1, 2, 3].map(() => log(client, { id, status: "secured" })));
    expect(await parts(client)).toEqual([[aed(8_000), aed(2_000)]]);
    await log(client, { status: "live", url: "https://example.com/a", price: aed(1_500), reason: "Agreed price" });
    expect(await parts(client)).toEqual([[aed(6_500), aed(2_000)]]);
    expect(await notices(client)).toEqual([["logged_hold", aed(2_000)], ["logged_live", aed(1_500)]]);
    // It is a normal story afterwards.
    await rows("select public.advance_story($1, $2, 'live', 'https://example.com/b')", [admin.id, id]);
    expect(await parts(client)).toEqual([[aed(6_500), 0]]);
    await expectHistoryAddsUp(client);
  });

  test("follows the client's rules: discount, included items and enough credit", async () => {
    const client = await clientWith(10_000);
    await log(client);
    await log(client);
    await expect(log(client)).rejects.toThrow("price_changed");
    await log(client, { expected: aed(1_900), included: "bio" });
    await expect(log(client, { expected: aed(1_900), included: "bio" })).rejects.toThrow("nothing_included_left");
    await expect(log(client, { price: aed(9_000), reason: "x", expected: aed(8_550) })).rejects.toThrow("not_enough_credit");
    expect(await ready(client)).toBe(aed(4_100));
    expect(await rows("select 1 from public.stories where company_id = $1", [client.companyId])).toHaveLength(3);
  });

  test("another price needs a reason, live needs a link, and only admins can", async () => {
    const client = await clientWith(10_000);
    await expect(log(client, { price: aed(1_000) })).rejects.toThrow("reason_required");
    await expect(log(client, { status: "live", url: "http://x.com" })).rejects.toThrow("live_link_required");
    await expect(log(client, { status: "cancelled" })).rejects.toThrow("wrong_step");
    await expect(log(client, { by: client })).rejects.toThrow("admin_only");
    await expect(log(client, { price: 0, reason: "x" })).rejects.toThrow("invalid_amount");
    expect(await ready(client)).toBe(aed(10_000));
  });
});

describe("publications", () => {
  type Values = { name: string; price?: number; active?: boolean; reason?: string | null; by?: Person };
  const save = (id: string, { name, price = aed(1_000), active = true, reason = null, by = admin }: Values) =>
    rows(`select public.save_publication($1, $2, $3, 'digital', $4, 5, 'Readers', '{Food}', '{UAE}', '{English}', $5, $6)`,
      [by.id, id, name, price, active, reason]);

  test("add, edit and hide, all logged, with no way to delete", async () => {
    const id = randomUUID();
    const name = `Test ${id}`;
    await save(id, { name });
    await expect(save(id, { name, price: aed(1_200) })).rejects.toThrow("reason_required");
    await expect(save(id, { name, reason: "x" })).rejects.toThrow("nothing_changed");
    await save(id, { name, price: aed(1_200), active: false, reason: "New rate" });
    await expect(save(randomUUID(), { name })).rejects.toThrow("name_taken");
    await expect(save(randomUUID(), { name: "x", by: await newPerson() })).rejects.toThrow("admin_only");
    const log = await rows("select action, before, after, reason from public.audit_log where subject = $1 order by id", [name]);
    expect(log[0]).toMatchObject({ action: "publication_added", before: null });
    expect(log[1]).toEqual({
      action: "publication_changed", reason: "New rate",
      before: { price_fils: aed(1_000), is_active: true }, after: { price_fils: aed(1_200), is_active: false },
    });
    const [{ allowed }] = await rows("select has_table_privilege('service_role', 'public.publications', 'delete') as allowed");
    expect(allowed).toBe(false);
  });
});

describe("rules", () => {
  // Rolled back every time, because other tests use the same rules.
  async function change(changes: unknown, check?: (query: typeof rows) => Promise<void>, by = admin, versionOffset = 0) {
    const connection = await pool.connect();
    const query = (async (sql: string, values: unknown[] = []) => (await connection.query(sql, values)).rows) as typeof rows;
    try {
      await query("begin");
      await query("select public.update_rules($1, version + $3, $2, 'New year') from public.settings", [by.id, JSON.stringify(changes), versionOffset]);
      await check?.(query);
    } finally {
      await query("rollback");
      connection.release();
    }
  }

  test("a change is logged and only touches new top-ups", async () => {
    const client = await clientWith(25_000);
    const before = await parts(client);
    await change({ bonus_1_bps: 900, vat_bps: 600 }, async (query) => {
      const [topup] = await query("select * from public.start_topup($1, $2, $3)", [client.id, aed(25_000), aed(26_500)]);
      expect(topup).toMatchObject({ bonus_fils: aed(2_250), vat_fils: aed(1_500) });
      const [log] = await query("select * from public.audit_log order by id desc limit 1");
      expect(log).toMatchObject({
        action: "rules_changed", reason: "New year", before: { bonus_1_bps: 800, vat_bps: 500 }, after: { bonus_1_bps: 900, vat_bps: 600 },
      });
    });
    expect(await parts(client)).toEqual(before);
  });

  test("bad values, other settings, old pages and clients are refused", async () => {
    for (const bad of [
      { bonus_1_bps: -1 }, { bonus_1_bps: 1_100 }, { bonus_1_from_fils: aed(50_000) }, { volume_discount_bps: 1_100 },
      { topup_min_fils: aed(20_000) }, { vat_bps: 9_000 }, { credit_valid_months: 0 }, { vat_bps: null }, { vat_bps: "5" },
      { silver_from_fils: 1 }, { version: 9 }, { low_balance_fils: -1 }, [], null,
    ]) await expect(change(bad)).rejects.toThrow(/invalid_rules|check constraint/);
    await expect(change({ vat_bps: 500 })).rejects.toThrow("nothing_changed");
    await expect(change({ vat_bps: 400 }, undefined, await newPerson())).rejects.toThrow("admin_only");
    await expect(change({ vat_bps: 400 }, undefined, admin, -1)).rejects.toThrow("rules_changed_meanwhile");
  });
});

test("the audit log can't be changed or deleted, even by the database owner", async () => {
  await clientWith(10_000).then((client) => placeStory(client, admin, aed(1_000), "live"));
  await expect(rows("update public.audit_log set reason = 'x'")).rejects.toThrow("audit_log_is_permanent");
  await expect(rows("delete from public.audit_log")).rejects.toThrow("audit_log_is_permanent");
  await expect(rows("truncate public.audit_log")).rejects.toThrow("audit_log_is_permanent");
});
