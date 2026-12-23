import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { quoteStory, type Story } from "@/lib/stories";
import { aed } from "../rules";
import { expectHistoryAddsUp, history, newPerson, parts, pool, rows, topUp, type Person } from "./helpers";

let admin: Person;
beforeAll(async () => { admin = await newPerson("admin"); });
afterAll(() => pool.end());

type Options = {
  id?: string; publicationId?: string; discountBps?: number; expected?: number;
  included?: string; replaces?: string; title?: string; files?: string;
};

async function request(person: Person, publication: string, options: Options = {}) {
  const [found] = await rows<{ id: string; price_fils: number }>(
    "select id, price_fils from public.publications where name = $1", [publication],
  );
  const { chargeFils } = quoteStory(found.price_fils, options.discountBps ?? 0);
  const [story] = await rows<Story>(
    "select * from public.request_story($1, $2, $3, $4, 'About it', $5, $6, $7, $8)",
    [
      person.id, options.id ?? randomUUID(), found.id, options.title ?? "Big news", options.files ?? null,
      options.included ?? null, options.replaces ?? null, options.expected ?? chargeFils,
    ],
  );
  return story;
}

/** A publication only one test uses, so changing it can't disturb the others. */
async function newPublication(priceFils: number) {
  const name = `Test ${randomUUID()}`;
  await rows(
    `insert into public.publications
       (name, tier, price_fils, turnaround_days, audience, sectors, markets, languages)
     values ($1, 'digital', $2, 5, 'Test', '{Test}', '{UAE}', '{English}')`,
    [name, priceFils],
  );
  return name;
}

const cancel = (person: Person, id: string) => rows("select public.cancel_story($1, $2)", [person.id, id]);
const advance = (id: string, to: string | null, url: string | null = null, by = admin) =>
  rows("select public.advance_story($1, $2, $3, $4)", [by.id, id, to, url]);
const close = (id: string, endedBy: string, reason: string | null = "Not this time", by = admin) =>
  rows("select public.close_story($1, $2, $3, $4)", [by.id, id, endedBy, reason]);
const choose = (person: Person, id: string, choice: string) =>
  rows("select public.choose_after_not_published($1, $2, $3)", [person.id, id, choice]);
const get = async (id: string) => (await rows<Story>("select * from public.stories where id = $1", [id]))[0];
const terms = async (person: Person) =>
  (await rows("select * from private.story_terms($1)", [person.companyId]))[0];
const notices = async (person: Person) =>
  (await rows<{ kind: string; amount_fils: number | null }>(
    "select kind, amount_fils from public.notifications where company_id = $1 order by id", [person.companyId],
  )).map((notice) => [notice.kind, notice.amount_fils]);
const LINK = "https://example.com/story";

async function goLive(id: string) {
  await advance(id, "pitching");
  await advance(id, "secured");
  await advance(id, "live", LINK);
}

async function balance(person: Person) {
  const all = await parts(person);
  const ready = all.reduce((sum, [available]) => sum + available, 0);
  const held = all.reduce((sum, [, onHold]) => sum + onHold, 0);
  return { ready, held, total: ready + held };
}

async function clientWith(...topups: number[]) {
  const client = await newPerson();
  for (const amount of topups) await topUp(client, aed(amount));
  return client;
}

test("the publications match the agreed list and sample prices", async () => {
  const list = await rows<{ name: string; tier: string; price: number }>(
    "select name, tier, price_fils / 100 as price from public.publications where name not like 'Test %'",
  );
  expect(Object.fromEntries(list.map(({ name, tier, price }) => [name, [tier, price]]))).toEqual({
    "The National": ["tier_1", 7500], "Gulf News": ["tier_1", 7000], "Khaleej Times": ["tier_1", 6500],
    "Al Bayan": ["tier_1", 6000], "Arab News": ["tier_1", 7000],
    "Arabian Business": ["business", 4500], "Gulf Business": ["business", 4000],
    "Entrepreneur Middle East": ["business", 4000], "Campaign Middle East": ["business", 3500],
    Argaam: ["business", 4000], "Caterer Middle East": ["business", 3000],
    "Lovin Dubai": ["digital", 2000], "What's On": ["digital", 2200],
    "Savoir Flair": ["digital", 2600], Wamda: ["digital", 2500],
  });
});

test("the agreed example: three requests, then one goes live", async () => {
  const client = await clientWith(25_000);
  const first = await request(client, "Arabian Business");
  await request(client, "Gulf Business");
  const third = await request(client, "Lovin Dubai", { discountBps: 500 });
  expect(third).toMatchObject({
    price_fils: aed(2_000), discount_bps: 500, discount_fils: aed(100),
    discount_reason: "volume", charge_fils: aed(1_900), status: "requested",
  });
  expect(await balance(client)).toEqual({ ready: aed(16_600), held: aed(10_400), total: aed(27_000) });

  await goLive(first.id);
  expect(await balance(client)).toEqual({ ready: aed(16_600), held: aed(5_900), total: aed(22_500) });
  expect(await get(first.id)).toMatchObject({ status: "live", live_url: LINK });

  await goLive(third.id);
  const charged = (await rows<{ description: string; amount_fils: number }>(
    "select description, amount_fils from public.transactions where company_id = $1 and type = 'deduct' order by id",
    [client.companyId],
  ));
  expect(charged[1]).toEqual({
    description: "Lovin Dubai: Big news (5% discount: 100 AED off)", amount_fils: aed(1_900),
  });
  await expectHistoryAddsUp(client);
});

describe("discount", () => {
  test("cancelled requests, drafts and old requests don't count", async () => {
    const client = await clientWith(25_000);
    const first = await request(client, "Lovin Dubai");
    const second = await request(client, "Lovin Dubai");
    expect(await terms(client)).toMatchObject({ discount_bps: 500 });
    await cancel(client, second.id);
    expect(await terms(client)).toMatchObject({ discount_bps: 0 });
    await request(client, "Lovin Dubai");
    expect(await terms(client)).toMatchObject({ discount_bps: 500 });
    await rows("update public.stories set requested_at = now() - interval '30 days' where id = $1", [first.id]);
    expect(await terms(client)).toMatchObject({ discount_bps: 0 });
  });

  test("is worked out by the server, whatever the page says", async () => {
    const client = await clientWith(25_000);
    await expect(request(client, "Lovin Dubai", { discountBps: 500 })).rejects.toThrow("price_changed");
    await expect(request(client, "Lovin Dubai", { expected: 1 })).rejects.toThrow("price_changed");
    expect(await rows("select 1 from public.stories where company_id = $1", [client.companyId])).toEqual([]);
  });
});

test("a price change doesn't affect existing requests", async () => {
  const client = await clientWith(10_000);
  const name = await newPublication(aed(2_000));
  const story = await request(client, name);
  await rows("update public.publications set price_fils = $2, is_active = false where name = $1", [name, aed(9_000)]);
  await goLive(story.id);
  expect(await get(story.id)).toMatchObject({ price_fils: aed(2_000), charge_fils: aed(2_000) });
  expect((await balance(client)).total).toBe(aed(8_000));
  await expect(request(client, name)).rejects.toThrow("publication_unavailable");
});

describe("requesting", () => {
  test("a double click holds credit once", async () => {
    const client = await clientWith(10_000);
    const id = randomUUID();
    const results = await Promise.all(Array.from({ length: 6 }, () => request(client, "Lovin Dubai", { id })));
    expect(new Set(results.map((story) => story.hold_id)).size).toBe(1);
    expect(await balance(client)).toEqual({ ready: aed(8_000), held: aed(2_000), total: aed(10_000) });
    expect(await notices(client)).toEqual([["requested", aed(2_000)]]);
  });

  test("two requests at once can't overspend: the second becomes a draft", async () => {
    const client = await clientWith(10_000);
    const results = await Promise.all([request(client, "The National"), request(client, "The National")]);
    expect(results.map((story) => story.status).sort()).toEqual(["draft", "requested"]);
    expect(await balance(client)).toEqual({ ready: aed(2_500), held: aed(7_500), total: aed(10_000) });
  });

  test("many at once give the discount from the third on", async () => {
    const client = await clientWith(50_000);
    // Each one says which amount it expects. Only the right ones get through.
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => request(client, "Lovin Dubai")),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(2);
    expect((await balance(client)).held).toBe(aed(4_000));
  });

  test("too little credit saves a draft that can be finished after a top-up", async () => {
    const client = await newPerson();
    const draft = await request(client, "The National", { title: "First try" });
    expect(draft).toMatchObject({ status: "draft", hold_id: null, charge_fils: null });
    expect(await history(client)).toEqual([]);
    expect(await notices(client)).toEqual([]);
    await topUp(client, aed(10_000));
    const done = await request(client, "Lovin Dubai", { id: draft.id, title: "Second try" });
    expect(done).toMatchObject({ id: draft.id, status: "requested", title: "Second try", charge_fils: aed(2_000) });
  });

  test("drafts can be deleted, requests can't", async () => {
    const client = await newPerson();
    const other = await newPerson();
    const draft = await request(client, "Lovin Dubai");
    const remove = (person: Person, id: string) => rows("select public.delete_draft($1, $2)", [person.id, id]);
    await remove(other, draft.id);
    expect(await get(draft.id)).toBeDefined();
    await remove(client, draft.id);
    expect(await get(draft.id)).toBeUndefined();
    await topUp(client, aed(10_000));
    const story = await request(client, "Lovin Dubai");
    await remove(client, story.id);
    expect(await get(story.id)).toBeDefined();
  });

  test("bad links and another client's story are refused", async () => {
    const client = await clientWith(10_000);
    const other = await clientWith(10_000);
    await expect(request(client, "Lovin Dubai", { files: "javascript:alert(1)" })).rejects.toThrow("check constraint");
    const theirs = await request(other, "Lovin Dubai");
    await expect(request(client, "Lovin Dubai", { id: theirs.id })).rejects.toThrow("story_not_found");
    await expect(request(client, "Lovin Dubai", { replaces: theirs.id })).rejects.toThrow("story_not_found");
    await expect(request(admin, "Lovin Dubai")).rejects.toThrow("not_a_client");
    expect((await balance(client)).held).toBe(0);
  });

  test("included press releases and bios are counted, even at once", async () => {
    const client = await clientWith(10_000);
    expect(await terms(client)).toMatchObject({ press_releases_left: 1, bios_left: 1 });
    const results = await Promise.allSettled([
      request(client, "Lovin Dubai", { included: "press_release" }),
      request(client, "Lovin Dubai", { included: "press_release" }),
    ]);
    const used = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    expect(used).toHaveLength(1);
    expect(await terms(client)).toMatchObject({ press_releases_left: 0, bios_left: 1 });
    await cancel(client, used[0].id);
    expect(await terms(client)).toMatchObject({ press_releases_left: 1, bios_left: 1 });
  });
});

describe("cancelling", () => {
  test("returns the full hold to the same parts, once, only while Requested", async () => {
    const client = await clientWith(25_000);
    const before = await parts(client);
    const story = await request(client, "The National");
    const results = await Promise.allSettled([cancel(client, story.id), cancel(client, story.id)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await parts(client)).toEqual(before);

    const next = await request(client, "The National");
    await advance(next.id, "pitching");
    await expect(cancel(client, next.id)).rejects.toThrow("too_late_to_cancel");
    expect((await balance(client)).held).toBe(aed(7_500));
    await expectHistoryAddsUp(client);
  });

  test("another client can't cancel it", async () => {
    const client = await clientWith(10_000);
    const story = await request(client, "Lovin Dubai");
    await expect(cancel(await newPerson(), story.id)).rejects.toThrow("story_not_found");
  });

  test("cancelling and moving forward at the same time: only one wins", async () => {
    const client = await clientWith(10_000);
    const story = await request(client, "Lovin Dubai");
    const results = await Promise.allSettled([cancel(client, story.id), advance(story.id, "pitching")]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const { status } = await get(story.id);
    expect((await balance(client)).held).toBe(status === "pitching" ? aed(2_000) : 0);
  });

  test("credit that expired while held gets 30 more days", async () => {
    const client = await clientWith(10_000);
    const story = await request(client, "Lovin Dubai");
    await rows("update public.credit_parts set expires_at = now() - interval '1 day' where company_id = $1", [client.companyId]);
    await cancel(client, story.id);
    expect(await balance(client)).toEqual({ ready: aed(2_000), held: 0, total: aed(2_000) });
    const [{ days }] = await rows<{ days: number }>(
      "select round(extract(epoch from expires_at - now()) / 86400)::int as days from public.credit_parts where company_id = $1",
      [client.companyId],
    );
    expect(days).toBe(30);
  });
});

describe("the agency", () => {
  test("moves one step at a time and charges once, even on a double click", async () => {
    const client = await clientWith(10_000);
    const story = await request(client, "Lovin Dubai");
    for (const wrong of ["secured", "live", "requested", "cancelled", null])
      await expect(advance(story.id, wrong, LINK)).rejects.toThrow("wrong_step");
    await advance(story.id, "pitching");
    await expect(advance(story.id, "pitching")).rejects.toThrow("wrong_step");
    await advance(story.id, "secured");
    const results = await Promise.allSettled([1, 2, 3].map(() => advance(story.id, "live", LINK)));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await balance(client)).toEqual({ ready: aed(8_000), held: 0, total: aed(8_000) });
    await expect(close(story.id, "agency")).rejects.toThrow("wrong_step");
    expect(await notices(client)).toEqual([
      ["requested", aed(2_000)], ["pitching", null], ["secured", null], ["live", aed(2_000)],
    ]);
  });

  test("needs a valid https link to go live, and nothing is charged without one", async () => {
    const client = await clientWith(10_000);
    const story = await request(client, "Lovin Dubai");
    await advance(story.id, "pitching");
    await advance(story.id, "secured");
    for (const bad of [null, "", "http://example.com/a", "https://", "https://nodot", "javascript:alert(1)"])
      await expect(advance(story.id, "live", bad)).rejects.toThrow("live_link_required");
    expect((await get(story.id)).status).toBe("secured");
    expect((await balance(client)).held).toBe(aed(2_000));
  });

  test("the story and the charge succeed or fail together", async () => {
    const client = await clientWith(10_000);
    const story = await request(client, "Lovin Dubai");
    await advance(story.id, "pitching");
    await advance(story.id, "secured");
    // Break the money side on purpose. The story must not go live.
    await rows("update public.holds set status = 'released' where id = $1", [story.hold_id]);
    await expect(advance(story.id, "live", LINK)).rejects.toThrow("hold_not_held");
    expect((await get(story.id)).status).toBe("secured");
  });

  test("needs a reason to cancel, and only admins can do any of it", async () => {
    const client = await clientWith(10_000);
    const story = await request(client, "Lovin Dubai");
    for (const empty of ["", "  ", null])
      await expect(close(story.id, "agency", empty)).rejects.toThrow("reason_required");
    await expect(close(story.id, "agency", "x", client)).rejects.toThrow("admin_only");
    await expect(advance(story.id, "pitching", null, client)).rejects.toThrow("admin_only");
    await expect(close(story.id, "outlet")).rejects.toThrow("wrong_step");
    await close(story.id, "agency", "Client asked by phone");
    expect(await get(story.id)).toMatchObject({ ended_by: "agency", end_reason: "Client asked by phone" });
    expect((await balance(client)).ready).toBe(aed(10_000));
  });
});

describe("when the outlet doesn't publish", () => {
  async function notPublished(client: Person) {
    const story = await request(client, "Lovin Dubai");
    await advance(story.id, "pitching");
    await close(story.id, "outlet", "No space this month");
    return story;
  }

  test("credit comes back and the client can keep it, once", async () => {
    const client = await clientWith(10_000);
    const story = await notPublished(client);
    expect(await balance(client)).toEqual({ ready: aed(10_000), held: 0, total: aed(10_000) });
    expect((await notices(client)).at(-1)).toEqual(["not_published", aed(2_000)]);
    await expect(choose(await newPerson(), story.id, "keep_credit")).rejects.toThrow("story_not_found");
    await choose(client, story.id, "keep_credit");
    await expect(choose(client, story.id, "refund")).rejects.toThrow("already_chosen");
  });

  test("another outlet is linked to the first story", async () => {
    const client = await clientWith(10_000);
    const story = await notPublished(client);
    const next = await request(client, "What's On", { replaces: story.id });
    expect(next.replaces_story_id).toBe(story.id);
    expect((await get(story.id)).next_choice).toBe("another_outlet");
  });

  test("a refund request is saved once for the admin, for paid credit only", async () => {
    const client = await clientWith(25_000);
    // Uses 24,000 of the paid credit, so the next story is part paid, part bonus.
    await rows("select public.hold_credit($1, $2, 'Filler', $3)", [client.companyId, aed(24_000), client.id]);
    const story = await notPublished(client);
    await Promise.allSettled([choose(client, story.id, "refund"), choose(client, story.id, "refund")]);
    const requests = await rows<{ id: string; paid_fils: number; status: string }>(
      "select * from public.refund_requests where story_id = $1", [story.id],
    );
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ paid_fils: aed(1_000), status: "open" });

    const answer = (by: Person, note: string) =>
      rows("select public.handle_refund_request($1, $2, $3)", [by.id, requests[0].id, note]);
    await expect(answer(client, "Yes")).rejects.toThrow("admin_only");
    await expect(answer(admin, " ")).rejects.toThrow("reason_required");
    const before = await balance(client);
    await answer(admin, "We will call you");
    await expect(answer(admin, "Again")).rejects.toThrow("already_handled");
    expect(await balance(client)).toEqual(before);
    expect((await notices(client)).at(-1)).toEqual(["refund_handled", null]);
  });

  test("a story paid only with bonus can't be refunded", async () => {
    const client = await clientWith(25_000);
    await rows("select public.hold_credit($1, $2, 'Filler', $3)", [client.companyId, aed(25_000), client.id]);
    const story = await notPublished(client);
    await expect(choose(client, story.id, "refund")).rejects.toThrow("only_bonus");
    expect((await get(story.id)).next_choice).toBeNull();
  });

  test("a story that wasn't ended by the outlet has no such choice", async () => {
    const client = await clientWith(10_000);
    const story = await request(client, "Lovin Dubai");
    await expect(choose(client, story.id, "refund")).rejects.toThrow("already_chosen");
  });
});
