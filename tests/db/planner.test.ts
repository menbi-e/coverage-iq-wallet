import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { pricePlan } from "@/lib/planner";
import type { Publication } from "@/lib/stories";
import { aed } from "../rules";
import { expectHistoryAddsUp, history, newPerson, parts, pool, rows, topUp, type Person } from "./helpers";

afterAll(() => pool.end());

let list: Publication[];
beforeAll(async () => {
  list = await rows<Publication>(
    `insert into public.publications
       (name, tier, price_fils, turnaround_days, audience, sectors, markets, languages)
     select 'Plan ' || gen_random_uuid(), 'digital', price, 5, 'Test', '{Test}', '{UAE}', '{English}'
     from unnest(array[200000, 300000, 400000, 500000, 600000]::bigint[]) price
     returning *`,
  );
  list.sort((a, b) => a.price_fils - b.price_fils);
});

type Item = { id: string; publication_id: string; title: string; description: string; expected_charge_fils: number };

/** A plan as the page sends it: priced with the same function the client sees. */
const makePlan = (publications: Publication[], discounts = [0, 0, 500, 500, 500]): Item[] =>
  pricePlan(publications, discounts).lines.map(({ publication, chargeFils }) => ({
    id: randomUUID(), publication_id: publication.id, title: "Big news", description: "About it",
    expected_charge_fils: chargeFils,
  }));
const send = async (person: Person, plan: unknown, budget: number) =>
  (await rows<{ count: number }>("select public.request_plan($1, $2, $3) as count", [
    person.id, budget, JSON.stringify(plan),
  ]))[0].count;
const stories = (person: Person) =>
  rows<{ status: string; charge_fils: number; discount_bps: number }>(
    "select * from public.stories where company_id = $1 order by price_fils", [person.companyId],
  );
const notices = async (person: Person) =>
  (await rows("select 1 from public.notifications where company_id = $1", [person.companyId])).length;

async function client(credit = 10_000) {
  const person = await newPerson();
  await topUp(person, aed(credit));
  return person;
}

/** Runs something that must fail, and checks that nothing at all is left behind. */
async function expectNothingChanged(person: Person, run: () => Promise<unknown>, message: string) {
  const before = [await parts(person), await history(person), await stories(person), await notices(person)];
  await expect(run()).rejects.toThrow(message);
  expect([await parts(person), await history(person), await stories(person), await notices(person)]).toEqual(before);
}

test("a plan holds the total the client saw, with the discount from the third story", async () => {
  const person = await client();
  // 2,000 + 3,000 + 4,000 with 5% off
  expect(await send(person, makePlan(list.slice(0, 3)), aed(8_800))).toBe(3);
  expect((await stories(person)).map((s) => [s.status, s.charge_fils, s.discount_bps])).toEqual([
    ["requested", aed(2_000), 0], ["requested", aed(3_000), 0], ["requested", aed(3_800), 500],
  ]);
  expect(await parts(person)).toEqual([[aed(1_200), aed(8_800)]]);
  await expectHistoryAddsUp(person);
});

test("a plan can't go over the budget, not even by one fils", async () => {
  const person = await client();
  await expectNothingChanged(person, () => send(person, makePlan(list.slice(0, 3)), aed(8_800) - 1), "plan_over_budget");
});

test("a plan can't go over the balance", async () => {
  const person = await client();
  await expectNothingChanged(person, () => send(person, makePlan(list.slice(0, 2)), aed(10_000) + 1), "plan_over_balance");
  await expectNothingChanged(person, () => send(person, makePlan(list.slice(2)), aed(10_000)), "plan_over_b");
  const empty = await newPerson();
  await expectNothingChanged(empty, () => send(empty, makePlan(list.slice(0, 1)), aed(2_000)), "plan_over_balance");
});

test("one failure cancels every request", async () => {
  const person = await client();
  const last = (change: Partial<Item>) =>
    makePlan(list.slice(0, 3)).map((item, index) => (index === 2 ? { ...item, ...change } : item));
  await expectNothingChanged(person, () => send(person, last({ publication_id: randomUUID() }), aed(10_000)), "publication_unavailable");
  await expectNothingChanged(person, () => send(person, last({ expected_charge_fils: aed(4_000) }), aed(10_000)), "price_changed");
  await expectNothingChanged(person, () => send(person, last({ title: " " }), aed(10_000)), "stories_title_check");

  // An outlet that is hidden while the client is writing.
  const [hidden] = await rows<Publication>(
    `insert into public.publications (name, tier, price_fils, turnaround_days, audience, sectors, markets, languages, is_active)
     values ($1, 'digital', 700000, 5, 'Test', '{Test}', '{UAE}', '{English}', false) returning *`,
    [`Hidden ${randomUUID()}`],
  );
  await expectNothingChanged(person, () => send(person, makePlan([list[0], hidden]), aed(10_000)), "publication_unavailable");
});

test("a double click sends once, also at the same moment", async () => {
  const person = await client(20_000);
  const plan = makePlan(list.slice(0, 3));
  expect(await Promise.all([1, 2, 3, 4].map(() => send(person, plan, aed(20_000))))).toEqual([3, 3, 3, 3]);
  expect(await send(person, plan, aed(20_000))).toBe(3);
  expect(await stories(person)).toHaveLength(3);
  expect(await parts(person)).toEqual([[aed(11_200), aed(8_800)]]);
  await expectHistoryAddsUp(person);
});

test("two different plans at the same moment can't use the same credit", async () => {
  const person = await client();
  const results = await Promise.allSettled(
    [1, 2, 3].map(() => send(person, makePlan(list.slice(0, 3)), aed(10_000))),
  );
  expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(await stories(person)).toHaveLength(3);
  await expectHistoryAddsUp(person);
});

test("an old page can't add to a plan that was already sent", async () => {
  const person = await client(20_000);
  const plan = makePlan(list.slice(0, 2));
  await send(person, plan, aed(20_000));
  const changed = plan.map((item) => ({ ...item, title: "Other news" }));
  await expectNothingChanged(person, () => send(person, changed, aed(20_000)), "plan_already_sent");
  const more = [...plan, ...makePlan([list[2]])];
  await expectNothingChanged(person, () => send(person, more, aed(20_000)), "plan_already_sent");
});

test("a plan never touches another client's story", async () => {
  const [person, other] = [await client(), await client()];
  const plan = makePlan(list.slice(0, 1));
  await send(other, plan, aed(2_000));
  await expectNothingChanged(person, () => send(person, plan, aed(2_000)), "story_not_found");
});

test("strange plans are refused", async () => {
  const person = await client(50_000);
  const [one] = makePlan([list[0]]);
  for (const plan of [
    [], {}, null, "x", [{}], [one, one], [one, { ...one, id: randomUUID() }],
    [...makePlan(list), ...makePlan(list)],
  ])
    await expectNothingChanged(person, () => send(person, plan, aed(50_000)), "invalid_plan");
  for (const budget of [0, -1])
    await expectNothingChanged(person, () => send(person, [one], budget), "invalid_plan");
  const admin = await newPerson("admin");
  await expect(send(admin, [one], aed(2_000))).rejects.toThrow("not_a_client");
});
