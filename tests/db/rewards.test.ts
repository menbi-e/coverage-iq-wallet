import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { aed } from "../rules";
import { expectHistoryAddsUp, history, newPerson, parts, placeStory, pool, rows, topUp, type Person } from "./helpers";

let admin: Person;
beforeAll(async () => { admin = await newPerson("admin"); });
afterAll(() => pool.end());

async function clientWith(...topups: number[]) {
  const client = await newPerson();
  for (const amount of topups) await topUp(client, aed(amount));
  return client;
}
type Tier = { tier: string; progress_fils: number; is_reached: boolean; used: number; available: number };
const tiers = (client: Person) => rows<Tier>("select * from private.tier_status($1)", [client.companyId]);
const available = async (client: Person) => (await tiers(client)).map((tier) => tier.available);
const nudges = (client: Person) =>
  rows<{ kind: string; title: string; body: string }>("select * from private.current_nudges($1) order by kind", [client.companyId]);
const tierNudge = async (client: Person) => (await nudges(client)).find(({ kind }) => kind === "tier_close")?.body;
const refund = (story: string, amount: number, left: number) =>
  rows("select public.refund_story($1, gen_random_uuid(), $2, $3, $4, 'Wrong photo')", [admin.id, story, amount, left]);

async function publication(tier: string, price: number) {
  const [{ id }] = await rows<{ id: string }>(
    `insert into public.publications (name, tier, price_fils, turnaround_days, audience, sectors, markets, languages)
     values ('Test ' || gen_random_uuid(), $1, $2, 5, 'Test', '{Test}', '{UAE}', '{English}') returning id`,
    [tier, price],
  );
  return id;
}
type Story = { id: string; status: string; charge_fils: number; discount_fils: number; discount_reason: string | null; promo_code: string | null; hold_id: string | null; free_feature_tier: string | null; price_fils: number };
async function request(client: Person, publicationId: string, charge: number, { code = null as string | null, free = false, id = randomUUID() as string } = {}) {
  const [story] = await rows<Story>(
    "select * from public.request_story($1, $2, $3, 'Big news', 'x', null, null, null, $4, $5, $6)",
    [client.id, id, publicationId, charge, code, free],
  );
  return story;
}
const advance = (story: string, ...steps: string[]) =>
  steps.reduce<Promise<unknown>>(
    (before, step) => before.then(() => rows("select public.advance_story($1, $2, $3, 'https://example.com/a')", [admin.id, story, step])),
    Promise.resolve(),
  );
const close = (story: string, by: string) =>
  rows("select public.close_story($1, $2, $3, 'No space')", [admin.id, story, by]);
const succeeded = (results: PromiseSettledResult<unknown>[]) => results.filter(({ status }) => status === "fulfilled").length;

type Promo = { code?: string; bps?: number; starts?: string; ends?: string; uses?: number; each?: number; active?: boolean; offer?: boolean };
async function promo({ code = `T${randomUUID().slice(0, 8).toUpperCase()}`, bps = 1000, starts = "-1 day", ends = "1 day", uses = 100, each = 100, active = true, offer = false }: Promo = {}, id: string = randomUUID(), reason: string | null = null, by = admin) {
  await rows(
    `select public.save_promo($1, $2, $3, 'Test offer', $4, now() + $5::interval, now() + $6::interval, $7, $8, $9, $10, $11)`,
    [by.id, id, code, bps, starts, ends, uses, each, active, offer, reason],
  );
  return { id, code };
}

describe("tiers", () => {
  test("a client with 7,100 AED of live stories sees exactly 2,900", async () => {
    const client = await clientWith(25_000);
    const story = await placeStory(client, admin, aed(7_100), "live");
    expect(await tierNudge(client)).toBe("Spend another 2,900 AED to unlock a free feature placement.");
    // Requested and unpublished stories don't count, only live ones.
    await placeStory(client, admin, aed(3_000), "requested");
    expect(await tierNudge(client)).toContain("2,900 AED");
    await refund(story, aed(200), aed(7_100));
    expect(await tierNudge(client)).toBeUndefined();
    await refund(story, 1, aed(6_900));
    expect((await tiers(client))[0].progress_fils).toBe(aed(6_900) - 1);
  });

  test("the next tier names what is really new", async () => {
    const client = await clientWith(100_000);
    await placeStory(client, admin, aed(28_500), "live");
    expect(await tierNudge(client)).toBe("Spend another 1,500 AED to unlock a free feature placement and priority pitching.");
    await placeStory(client, admin, aed(45_000) + 1, "live");
    expect(await tierNudge(client)).toBe("Spend another 1,499.99 AED to unlock a free feature placement.");
  });

  test("refunding a story lowers the tier, locks unused perks and keeps used ones", async () => {
    const client = await clientWith(50_000);
    const first = await placeStory(client, admin, aed(10_000), "live");
    const second = await placeStory(client, admin, aed(20_000), "live");
    expect(await available(client)).toEqual([1, 1, 0]);
    const free = await request(client, await publication("digital", aed(2_600)), 0, { free: true });
    expect(free).toMatchObject({ charge_fils: 0, price_fils: aed(2_600), hold_id: null, free_feature_tier: "silver", status: "requested" });

    await refund(second, aed(1), aed(20_000));
    expect((await tiers(client)).map((tier) => tier.is_reached)).toEqual([true, false, false]);
    expect(await available(client)).toEqual([0, 0, 0]);
    await refund(first, aed(10_000), aed(10_000));
    await refund(second, aed(19_999), aed(19_999));
    expect((await tiers(client)).map((tier) => tier.is_reached)).toEqual([false, false, false]);
    await advance(free.id, "pitching", "secured", "live");
    expect((await tiers(client))[0]).toMatchObject({ progress_fils: 0, used: 1, available: 0 });

    // Reached again: the used one doesn't come back, the unused one does.
    await placeStory(client, admin, aed(32_000), "live");
    expect(await available(client)).toEqual([0, 1, 0]);
    await expectHistoryAddsUp(client);
  });
});

describe("free features", () => {
  test("can't be used twice, even with many clicks at once", async () => {
    const client = await clientWith(25_000);
    await placeStory(client, admin, aed(10_000), "live");
    const outlet = await publication("digital", aed(2_000));
    const before = await parts(client);
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => request(client, outlet, 0, { free: true })));
    expect(succeeded(results)).toBe(1);
    expect((await tiers(client))[0]).toMatchObject({ used: 1, available: 0 });
    // The same page sent twice is one story.
    const id = randomUUID();
    await rows("update public.stories set status = 'cancelled', cancelled_at = now(), ended_by = 'client' where company_id = $1 and free_feature_tier is not null", [client.companyId]);
    await Promise.all([1, 2, 3].map(() => request(client, outlet, 0, { free: true, id })));
    expect((await tiers(client))[0].used).toBe(1);
    expect(await parts(client)).toEqual(before);
    expect((await history(client)).filter(({ amount_fils }) => amount_fils === 0)).toEqual([]);
  });

  test("only for the right type, up to the limit, and only once the tier is reached", async () => {
    const client = await clientWith(100_000);
    const digital = await publication("digital", aed(2_600));
    await expect(request(client, digital, 0, { free: true })).rejects.toThrow("free_feature_unavailable");
    await placeStory(client, admin, aed(75_000), "live");
    expect(await available(client)).toEqual([1, 1, 1]);
    for (const [tier, price] of [["digital", aed(2_600) + 1], ["business", aed(4_500) + 1], ["tier_1", aed(100)]] as const)
      await expect(request(client, await publication(tier, price), 0, { free: true })).rejects.toThrow("free_feature_unavailable");
    expect((await request(client, await publication("business", aed(4_500)), 0, { free: true })).free_feature_tier).toBe("platinum");
    expect((await request(client, digital, 0, { free: true })).free_feature_tier).toBe("silver");
    expect((await request(client, digital, 0, { free: true })).free_feature_tier).toBe("gold");
    expect(await available(client)).toEqual([0, 0, 0]);
    // Free features don't count towards the discount for several stories.
    const [terms] = await rows("select * from private.story_terms($1)", [client.companyId]);
    expect(terms).toMatchObject({ discount_bps: 0 });
  });

  test("come back when the story is cancelled or not published, with no money moved", async () => {
    const client = await clientWith(10_000);
    await placeStory(client, admin, aed(10_000), "live");
    const outlet = await publication("digital", aed(2_000));
    const entries = (await history(client)).length;
    // No credit left at all, and it still works.
    const first = await request(client, outlet, 0, { free: true });
    await rows("select public.cancel_story($1, $2)", [client.id, first.id]);
    expect(await available(client)).toEqual([1, 0, 0]);
    const second = await request(client, outlet, 0, { free: true });
    await advance(second.id, "pitching");
    await close(second.id, "outlet");
    expect(await available(client)).toEqual([1, 0, 0]);
    await expect(rows("select public.choose_after_not_published($1, $2, 'refund')", [client.id, second.id])).rejects.toThrow("only_bonus");
    const third = await request(client, outlet, 0, { free: true });
    await advance(third.id, "pitching", "secured", "live");
    await expect(refund(third.id, 1, 0)).rejects.toThrow("more_than_charged");
    expect(await history(client)).toHaveLength(entries);
  });
});

describe("promo codes", () => {
  test("promo and volume discount never add up, and the better one wins", async () => {
    const client = await clientWith(100_000);
    const outlet = await publication("business", aed(4_000));
    const { code } = await promo({ bps: 800 });
    const small = await promo({ bps: 300 });
    const same = await promo({ bps: 500 });

    const first = await request(client, outlet, aed(3_680), { code: ` ${code.toLowerCase()} ` });
    expect(first).toMatchObject({ discount_fils: aed(320), discount_reason: "promo", promo_code: code });
    expect((await rows("select description from public.transactions where hold_id = $1", [first.hold_id]))[0])
      .toEqual({ description: expect.stringContaining(`(8% discount with code ${code}: 320 AED off)`) });
    await request(client, outlet, aed(4_000));

    // The third story: 5% for several stories.
    for (const { code: weaker } of [small, same])
      expect(await request(client, outlet, aed(3_800), { code: weaker })).toMatchObject({ discount_fils: aed(200), discount_reason: "volume", promo_code: null });
    expect(await rows("select uses from (select count(*)::int as uses from public.stories where promo_id = any($1)) x", [[small.id, same.id]])).toEqual([{ uses: 0 }]);
    await expect(request(client, outlet, aed(3_480), { code })).rejects.toThrow("price_changed");
    expect(await request(client, outlet, aed(3_680), { code })).toMatchObject({ discount_fils: aed(320), discount_reason: "promo" });
    await expectHistoryAddsUp(client);
  });

  test("never above the maximum discount", async () => {
    await expect(promo({ bps: 1001 })).rejects.toThrow("promo_too_high");
    const client = await clientWith(10_000);
    const { id, code } = await promo();
    // As if the maximum was higher when the code was made.
    await rows("update public.promo_codes set percent_bps = 3000 where id = $1", [id]);
    expect(await request(client, await publication("business", aed(4_000)), aed(3_600), { code })).toMatchObject({ discount_fils: aed(400) });
  });

  test("ended, future, switched-off, unknown and used-up codes are refused", async () => {
    const [client, other] = await Promise.all([clientWith(25_000), clientWith(25_000)]);
    const outlet = await publication("digital", aed(1_000));
    const future = await promo({ starts: "1 hour" });
    const off = await promo({ active: false });
    const over = await promo();
    await rows("update public.promo_codes set ends_at = now() where id = $1", [over.id]);
    const once = await promo({ uses: 2, each: 1 });
    await request(client, outlet, aed(900), { code: once.code });
    await expect(request(client, outlet, aed(900), { code: once.code })).rejects.toThrow("promo_used_by_you");
    await request(other, outlet, aed(900), { code: once.code });
    for (const [code, problem] of [[future.code, "promo_not_started"], [off.code, "promo_ended"], [over.code, "promo_ended"], ["NOPE99", "promo_not_found"]])
      await expect(request(client, outlet, aed(900), { code })).rejects.toThrow(problem);
    await expect(request(await clientWith(10_000), outlet, aed(900), { code: once.code })).rejects.toThrow("promo_used_up");
    // A code can't be saved with an end in the past.
    await expect(promo({ starts: "-2 days", ends: "-1 day" })).rejects.toThrow("promo_already_over");
  });

  test("the last use goes to one client, even when many ask at once", async () => {
    const clients = await Promise.all(Array.from({ length: 5 }, () => clientWith(10_000)));
    const outlet = await publication("digital", aed(1_000));
    const { code } = await promo({ uses: 2, each: 1 });
    const results = await Promise.allSettled(clients.map((client) => request(client, outlet, aed(900), { code })));
    expect(succeeded(results)).toBe(2);
  });

  test("a cancelled or unpublished story gives the use back", async () => {
    const client = await clientWith(10_000);
    const outlet = await publication("digital", aed(1_000));
    const { code } = await promo({ uses: 1, each: 1 });
    const first = await request(client, outlet, aed(900), { code });
    await rows("select public.cancel_story($1, $2)", [client.id, first.id]);
    const second = await request(client, outlet, aed(900), { code });
    await advance(second.id, "pitching");
    await close(second.id, "outlet");
    const third = await request(client, outlet, aed(900), { code });
    await expect(request(client, outlet, aed(900), { code })).rejects.toThrow("promo_used");
    await advance(third.id, "pitching", "secured", "live");
    await refund(third.id, aed(900), aed(900));
    await expect(request(client, outlet, aed(900), { code })).rejects.toThrow("promo_used");
  });

  test("a draft keeps its code without using it up", async () => {
    const client = await clientWith(10_000);
    const outlet = await publication("tier_1", aed(20_000));
    const { id, code } = await promo({ uses: 1, each: 1 });
    expect(await request(client, outlet, aed(18_000), { code })).toMatchObject({ status: "draft", promo_code: code, discount_reason: null });
    expect(await rows("select private.promo_problem($1, $2) as problem", [id, client.companyId])).toEqual([{ problem: null }]);
  });

  test("later changes to prices or codes don't touch old requests", async () => {
    const client = await clientWith(25_000);
    const outlet = await publication("business", aed(4_000));
    const { id, code } = await promo();
    const story = await request(client, outlet, aed(3_600), { code });
    await rows("select public.save_publication($1, $2, 'Test ' || gen_random_uuid(), 'business', 900000, 5, 'x', '{x}', '{UAE}', '{English}', true, 'New rate')", [admin.id, outlet]);
    await promo({ code, bps: 100, active: false }, id, "Ended early");
    await advance(story.id, "pitching", "secured", "live");
    expect((await rows("select * from public.stories where id = $1", [story.id]))[0])
      .toMatchObject({ price_fils: aed(4_000), discount_fils: aed(400), charge_fils: aed(3_600), promo_code: code });
    expect((await history(client)).at(-1)).toMatchObject({ type: "deduct", amount_fils: aed(3_600) });
  });

  test("changes need an admin and a reason, are logged, and the code itself is fixed", async () => {
    const { id, code } = await promo();
    await expect(promo({ code, bps: 900 }, id)).rejects.toThrow("reason_required");
    await expect(promo({ bps: 900 }, id, "x")).rejects.toThrow("code_is_fixed");
    await expect(promo({ code })).rejects.toThrow("code_taken");
    await expect(promo({}, randomUUID(), null, await newPerson())).rejects.toThrow("admin_only");
    for (const wrong of [{ code: "A" }, { code: "HAS SPACE" }, { ends: "-2 days" }, { uses: 0 }, { uses: 1, each: 2 }, { bps: 0 }])
      await expect(promo(wrong)).rejects.toThrow(/invalid_promo|promo_already_over/);
    await rows("select public.save_promo($1, id, code, title, 900, starts_at, ends_at, max_uses, max_uses_per_client, is_active, is_offer, 'Too generous') from public.promo_codes where id = $2", [admin.id, id]);
    expect((await rows("select * from public.audit_log where subject = $1 order by id desc limit 1", [code]))[0])
      .toMatchObject({ action: "promo_changed", before: { percent_bps: 1000 }, after: { percent_bps: 900 }, reason: "Too generous" });
  });
});

describe("nudges", () => {
  // Nudges run for every client at once, at most once an hour.
  const run = async () => {
    await rows("update public.job_state set nudges_run_at = '-infinity'");
    await rows("select public.run_nudges()");
  };
  // Offers of other tests are for every client, so they are left out here.
  const own = async (client: Person) => (await nudges(client)).filter(({ kind }) => kind !== "offer_ending");
  const sent = async (client: Person) =>
    (await rows<{ nudge_kind: string }>("select nudge_kind from public.notifications where company_id = $1 and kind = 'nudge' and nudge_kind <> 'offer_ending' order by nudge_kind", [client.companyId])).map(({ nudge_kind }) => nudge_kind);

  test("low balance and expiring credit show exact amounts, and stop when no longer true", async () => {
    const fresh = await newPerson();
    expect(await own(fresh)).toEqual([]);
    const client = await clientWith(10_000);
    expect(await own(client)).toEqual([]);
    await placeStory(client, admin, aed(5_000) + 50, "requested");
    expect(await own(client)).toMatchObject([{ kind: "low_balance", body: "You have 4,999.50 AED ready to spend. Top up to keep your stories moving." }]);
    await rows("update public.credit_parts set expires_at = '2020-01-01' where company_id = $1", [client.companyId]);
    await rows("update public.credit_parts set expires_at = now() + interval '10 days' where company_id = $1", [client.companyId]);
    expect(await own(client)).toMatchObject([{ kind: "credit_expiring", body: expect.stringMatching(/^4,999.50 AED expires soon, starting on \d/) }, { kind: "low_balance" }]);
    await topUp(client, aed(10_000));
    expect((await own(client)).map(({ kind }) => kind)).toEqual(["credit_expiring"]);
  });

  test("the same nudge isn't repeated within 7 days, and two runs at once make one", async () => {
    const client = await clientWith(10_000);
    await placeStory(client, admin, aed(8_000), "live");
    await rows("update public.job_state set nudges_run_at = '-infinity'");
    await Promise.all([1, 2, 3].map(() => rows("select public.run_nudges()")));
    expect(await sent(client)).toEqual(["low_balance", "tier_close"]);
    await run();
    expect(await sent(client)).toHaveLength(2);
    const old = "update public.notifications set created_at = now() - $2::interval where company_id = $1 and kind = 'nudge'";
    await rows(old, [client.companyId, "6 days 23 hours"]);
    await run();
    const count = async () => (await rows<{ n: number }>("select count(*) as n from public.emails e join public.notifications n on n.id = e.notification_id where n.company_id = $1 and n.nudge_kind <> 'offer_ending' and n.created_at > now() - interval '1 day'", [client.companyId]))[0].n;
    expect(await count()).toBe(0);
    await rows(old, [client.companyId, "7 days 1 hour"]);
    await run();
    expect(await count()).toBe(2);
    expect(await sent(client)).toHaveLength(2);
  });

  test("offers ending soon are only shown while they help this client", async () => {
    const client = await clientWith(25_000);
    const { code } = await promo({ ends: "3 hours", offer: true, each: 1 });
    await promo({ ends: "10 days", offer: true });
    await promo({ ends: "3 hours" });
    const mine = async () => (await nudges(client)).filter(({ body }) => body.includes(code));
    expect(await mine()).toMatchObject([{ kind: "offer_ending", title: "10% off ends soon", body: expect.stringContaining(`Use code ${code} before `) }]);
    await request(client, await publication("digital", aed(1_000)), aed(900), { code });
    expect(await mine()).toEqual([]);
  });

  test("wording can be changed by admins only, with known words only", async () => {
    const save = (by: Person, body: string, on = true) => rows(
      "select public.save_nudge($1, 'credit_expiring', version, $2, title, $3, 'Friendlier') from public.nudge_messages where kind = 'credit_expiring'", [by.id, on, body]);
    const [{ body: original }] = await rows<{ body: string }>("select body from public.nudge_messages where kind = 'credit_expiring'");
    await expect(save(await newPerson(), "Hi")).rejects.toThrow("admin_only");
    for (const wrong of ["{perk} soon", "Use {amount", "{}"]) await expect(save(admin, wrong)).rejects.toThrow("unknown_word");
    await expect(save(admin, " ")).rejects.toThrow("invalid_nudge");
    await expect(save(admin, original)).rejects.toThrow("nothing_changed");
    await save(admin, `${original} Soon!`);
    expect((await rows("select action, subject, after from public.audit_log where action = 'nudge_changed' order by id desc limit 1"))[0])
      .toEqual({ action: "nudge_changed", subject: "credit_expiring", after: { body: `${original} Soon!` } });
    await save(admin, original);
  });
});

test("tier rules are checked, and only admins can change them", async () => {
  const update = (changes: object, by = admin) =>
    rows("select public.update_rules($1, version, $2, 'Test') from public.settings", [by.id, changes]);
  for (const wrong of [{ silver_from_fils: 0 }, { gold_from_fils: aed(10_000) }, { platinum_from_fils: aed(30_000) }, { silver_free_digital_features: 11 }, { free_digital_max_fils: 0 }, { tier_nudge_fils: -1 }, { offer_ending_hours: 0 }])
    await expect(update(wrong)).rejects.toThrow("invalid_rules");
  await expect(update({ silver_from_fils: 1 }, await newPerson())).rejects.toThrow("admin_only");
});

test("the refund preview shows the bonus that would go, and matches the real refund", async () => {
  const client = await clientWith(25_000);
  const story = await placeStory(client, admin, aed(4_000), "not_published");
  const [preview] = await rows("select sum(paid_fils)::bigint as paid, sum(vat_fils)::bigint as vat, sum(bonus_fils)::bigint as bonus from private.story_refund_lines($1)", [story]);
  expect(preview).toEqual({ paid: aed(4_000), vat: aed(200), bonus: aed(2_000) });
  await rows("select public.choose_after_not_published($1, $2, 'refund')", [client.id, story]);
  const lines = await rows("select paid_fils as paid, vat_fils as vat, bonus_fils as bonus from private.refund_lines((select id from public.refund_requests where story_id = $1))", [story]);
  expect(lines).toEqual([preview]);
});
