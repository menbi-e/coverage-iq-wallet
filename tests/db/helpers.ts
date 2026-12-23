import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect } from "vitest";
import { quoteTopup } from "@/lib/money";
import { RULES } from "../rules";

// Money columns are bigint, which pg returns as text by default.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);

export const pool = new pg.Pool({ connectionString: process.env.TEST_DB_URL, max: 12 });

export async function rows<T = Record<string, unknown>>(sql: string, values: unknown[] = []) {
  return (await pool.query(sql, values)).rows as T[];
}

export type Person = { id: string; companyId: string };

/** A new user, the same way sign up makes one. */
export async function newPerson(role: "client" | "admin" = "client"): Promise<Person> {
  const id = randomUUID();
  await rows(
    `insert into auth.users (id, email, raw_user_meta_data, aud, role)
     values ($1, $2, '{"full_name":"Test","company_name":"Test Co"}', 'authenticated', 'authenticated')`,
    [id, `${id}@example.com`],
  );
  const [profile] = await rows<{ company_id: string }>(
    "update public.profiles set role = $2 where id = $1 returning company_id",
    [id, role],
  );
  return { id, companyId: profile.company_id };
}

export async function startTopup(person: Person, creditFils: number, sessionId = `cs_${randomUUID()}`) {
  const { totalFils } = quoteTopup(creditFils, RULES);
  const [topup] = await rows<{ id: string; total_fils: number; bonus_fils: number; vat_fils: number }>(
    "select * from public.start_topup($1, $2, $3)",
    [person.id, creditFils, totalFils],
  );
  await rows("select public.link_topup_checkout($1, $2)", [topup.id, sessionId]);
  return { ...topup, sessionId };
}

export async function payTopup(topup: { id: string; sessionId: string; total_fils: number }) {
  const [{ added }] = await rows<{ added: boolean }>(
    "select public.add_topup($1, $2, $3, $4, 'aed') as added",
    [topup.id, topup.sessionId, `pi_${topup.id}`, topup.total_fils],
  );
  return added;
}

export async function topUp(person: Person, creditFils: number) {
  const topup = await startTopup(person, creditFils);
  await payTopup(topup);
  return topup;
}

export async function hold(person: Person, fils: number) {
  const [{ id }] = await rows<{ id: string }>(
    "select public.hold_credit($1, $2, 'Test story', $3) as id",
    [person.companyId, fils, person.id],
  );
  return id;
}

/** Credit parts as [available, held], oldest top-up first, paid before bonus. */
export async function parts(person: Person) {
  const result = await rows<{ available_fils: number; held_fils: number }>(
    `select available_fils, held_fils from public.credit_parts
     where company_id = $1 order by created_at, topup_id, kind = 'bonus'`,
    [person.companyId],
  );
  return result.map((part) => [part.available_fils, part.held_fils]);
}

export async function history(person: Person) {
  return rows<{
    type: string;
    paid_fils: number;
    bonus_fils: number;
    amount_fils: number;
    ready_after_fils: number;
    held_after_fils: number;
    reason: string | null;
  }>("select * from public.transactions where company_id = $1 order by id", [person.companyId]);
}

/** Replays the whole history and checks it gives exactly the current balances. */
export async function expectHistoryAddsUp(person: Person) {
  let ready = 0;
  let held = 0;
  for (const entry of await history(person)) {
    const amount = entry.amount_fils;
    if (["topup", "release", "refund", "adjust_add", "referral_add", "cash_refund_returned"].includes(entry.type)) ready += amount;
    if (["hold", "expire", "adjust_remove", "referral_remove"].includes(entry.type)) ready -= amount;
    if (entry.type === "hold") held += amount;
    if (["release", "deduct", "cash_refund"].includes(entry.type)) held -= amount;
    expect([entry.ready_after_fils, entry.held_after_fils]).toEqual([ready, held]);
  }
  const current = await parts(person);
  expect(current.reduce((sum, [available]) => sum + available, 0)).toBe(ready);
  expect(current.reduce((sum, [, onHold]) => sum + onHold, 0)).toBe(held);
}

/** Requests a story at the given price, and moves it to the given status. */
export async function placeStory(
  client: Person,
  admin: Person,
  priceFils: number,
  status: "requested" | "live" | "not_published",
) {
  const name = `Test ${randomUUID()}`;
  await rows(
    `insert into public.publications
       (name, tier, price_fils, turnaround_days, audience, sectors, markets, languages)
     values ($1, 'digital', $2, 5, 'Test', '{Test}', '{UAE}', '{English}')`,
    [name, priceFils],
  );
  const [{ id }] = await rows<{ id: string }>(
    `select s.id from public.publications p, private.story_terms($2) t, public.request_story(
       $1, gen_random_uuid(), p.id, 'Big news', 'x', null, null, null,
       p.price_fils - p.price_fils * t.discount_bps / 10000) s
     where p.name = $3`,
    [client.id, client.companyId, name],
  );
  const advance = (to: string) =>
    rows("select public.advance_story($1, $2, $3, 'https://example.com/a')", [admin.id, id, to]);
  if (status !== "requested") await advance("pitching");
  if (status === "live") {
    await advance("secured");
    await advance("live");
  }
  if (status === "not_published")
    await rows("select public.close_story($1, $2, 'outlet', 'No space')", [admin.id, id]);
  return id;
}
