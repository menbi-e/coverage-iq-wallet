import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, test } from "vitest";
import { aed } from "../rules";
import { expectHistoryAddsUp, history, hold, newPerson, parts, payTopup, placeStory, pool, rows, startTopup, topUp, type Person } from "./helpers";

beforeEach(() => setRules({}));
afterAll(async () => {
  await setRules({});
  await pool.end();
});

type Rules = { reward?: number; max?: number };
const setRules = ({ reward = aed(500), max = 5 }: Rules) =>
  rows("update public.settings set referral_reward_fils = $1, referral_max_per_year = $2, referral_min_topup_fils = $3", [
    reward, max, aed(10_000),
  ]);

type Client = Person & { email: string; code: string };

/** A client who confirmed their email, with a company of their own unless told otherwise. */
async function join({ invitedBy, email, company }: { invitedBy?: Client | string; email?: string; company?: string } = {}): Promise<Client> {
  const id = randomUUID();
  const unique = randomUUID().slice(0, 8);
  const address = email ?? `sara@${unique}.ae`;
  const code = typeof invitedBy === "string" ? invitedBy : invitedBy?.code;
  await rows(
    `insert into auth.users (id, email, raw_user_meta_data, aud, role, email_confirmed_at)
     values ($1, $2, $3, 'authenticated', 'authenticated', now())`,
    [id, address, { full_name: "Sara", company_name: company ?? `Company ${unique}`, invite_code: code }],
  );
  const [found] = await rows<{ id: string; invite_code: string }>(
    "select c.id, c.invite_code from public.companies c join public.profiles p on p.company_id = c.id where p.id = $1", [id],
  );
  return { id, companyId: found.id, email: address, code: found.invite_code };
}

const invite = async (client: Person) =>
  (await rows<{ id: string; status: string; not_counted_reason: string | null; referrer_rewarded: boolean }>(
    "select * from public.referrals where new_company_id = $1", [client.companyId],
  ))[0];
const rewards = async (person: Person) =>
  (await history(person)).filter(({ type }) => type.startsWith("referral")).map(({ type, bonus_fils, paid_fils }) => [type, bonus_fils, paid_fils]);
const REWARD = ["referral_add", aed(500), 0];

test("both sides get the reward once, even when the payment arrives many times at once", async () => {
  const sara = await join();
  const omar = await join({ invitedBy: sara });
  const topup = await startTopup(omar, aed(10_000));
  expect(await rewards(omar)).toEqual([]);
  await Promise.all(Array.from({ length: 6 }, () => payTopup(topup)));
  expect(await payTopup(topup)).toBe(false);
  await topUp(omar, aed(25_000));

  for (const person of [sara, omar]) {
    expect(await rewards(person)).toEqual([REWARD]);
    await expectHistoryAddsUp(person);
  }
  expect(await invite(omar)).toMatchObject({ status: "rewarded", referrer_rewarded: true });
  const log = await rows<{ company_id: string; actor_name: string }>(
    "select * from public.audit_log where action = 'referral_rewarded' and company_id = any($1)", [[sara.companyId, omar.companyId]],
  );
  expect(log).toHaveLength(2);
});

test("the reward is told in the app, without the other client's name", async () => {
  const sara = await join({ company: `Secret Sara ${randomUUID()}` });
  const omar = await join({ invitedBy: sara, company: `Hidden Omar ${randomUUID()}` });
  await topUp(omar, aed(10_000));
  for (const [person, other] of [[sara, "Omar"], [omar, "Sara"]] as const) {
    const seen = JSON.stringify([
      await rows("select * from public.transactions where company_id = $1", [person.companyId]),
      await rows("select * from public.notifications where company_id = $1", [person.companyId]),
    ]);
    expect(seen).toContain("referral_reward");
    expect(seen).not.toContain(other);
  }
});

test("nobody can invite themselves or a client you already had", async () => {
  const domain = `${randomUUID().slice(0, 8)}.ae`;
  const name = `Noor ${randomUUID().slice(0, 8)}`;
  const box = `noor${randomUUID().slice(0, 8)}`;
  const sara = await join({ email: `sara@${domain}`, company: `${name} LLC` });
  const gmail = await join({ email: `${box}@gmail.com` });
  const old = await join();
  for (const tryAgain of [
    { invitedBy: sara, email: `other@${domain}` }, // The same company address.
    { invitedBy: sara, company: `${name.toUpperCase()} L.L.C.` }, // The same company name.
    { invitedBy: gmail, email: `${box.slice(0, 4)}.${box.slice(4)}+2@gmail.com` }, // The same inbox.
    { invitedBy: sara, email: `new@${old.email.split("@")[1]}` }, // A client from before, invited by someone else.
  ]) {
    const person = await join(tryAgain);
    await topUp(person, aed(10_000));
    expect(await invite(person)).toMatchObject({ status: "not_counted", not_counted_reason: "known_client" });
    expect(await rewards(person)).toEqual([]);
  }
  expect(await rewards(sara)).toEqual([]);
  expect(await rewards(gmail)).toEqual([]);
  await expect(
    rows("insert into public.referrals (referrer_company_id, new_company_id) values ($1, $1)", [sara.companyId]),
  ).rejects.toThrow("not_yourself");
});

test("two strangers with free email addresses are not the same client", async () => {
  const sara = await join({ email: `a${randomUUID().slice(0, 8)}@gmail.com` });
  const omar = await join({ invitedBy: sara, email: `b${randomUUID().slice(0, 8)}@gmail.com` });
  await topUp(omar, aed(10_000));
  expect(await rewards(omar)).toEqual([REWARD]);
});

test("a wrong code never stops a sign-up, and admins can't invite", async () => {
  const admin = await newPerson("admin");
  const [{ invite_code }] = await rows<{ invite_code: string }>("select invite_code from public.companies where id = $1", [admin.companyId]);
  for (const code of ["nope", "'; drop table x", invite_code]) {
    const person = await join({ invitedBy: code });
    expect(await invite(person)).toBeUndefined();
    expect(await rows("select * from public.invite_offer($1)", [code])).toEqual([]);
  }
});

test("only a first top-up that is large enough counts", async () => {
  const sara = await join();
  await rows("update public.settings set referral_min_topup_fils = $1", [aed(20_000)]);
  const omar = await join({ invitedBy: sara });
  await topUp(omar, aed(10_000));
  await topUp(omar, aed(25_000));
  expect(await invite(omar)).toMatchObject({ status: "not_counted", not_counted_reason: "small_topup" });
  expect(await rewards(sara)).toEqual([]);

  await setRules({ reward: 0 });
  const lina = await join({ invitedBy: sara });
  await topUp(lina, aed(10_000));
  expect(await invite(lina)).toMatchObject({ not_counted_reason: "switched_off" });
});

test("the yearly limit holds when many friends pay at the same moment", async () => {
  const sara = await join();
  const friends = await Promise.all(Array.from({ length: 8 }, () => join({ invitedBy: sara })));
  const topups = await Promise.all(friends.map((friend) => startTopup(friend, aed(10_000))));
  await Promise.all(topups.map(payTopup));
  expect(await rewards(sara)).toHaveLength(5);
  await expectHistoryAddsUp(sara);
  // The new clients did nothing wrong, so all of them get theirs.
  for (const friend of friends) expect(await rewards(friend)).toEqual([REWARD]);

  // A year later there is room again.
  await rows("update public.referrals set decided_at = now() - interval '366 days' where referrer_company_id = $1", [sara.companyId]);
  await topUp(await join({ invitedBy: sara }), aed(10_000));
  expect(await rewards(sara)).toHaveLength(6);
});

test("a client invited by a friend can invite others at the same time", async () => {
  for (let round = 0; round < 5; round++) {
    const first = await join();
    const second = await join({ invitedBy: first });
    const third = await join({ invitedBy: second });
    const [a, b] = await Promise.all([startTopup(second, aed(10_000)), startTopup(third, aed(10_000))]);
    await Promise.all([payTopup(a), payTopup(b)]);
    expect((await Promise.all([first, second, third].map(rewards))).map((list) => list.length)).toEqual([1, 2, 1]);
  }
});

/** Asks for the first top-up back, and lets Stripe confirm it. */
async function refundInCash(client: Person, admin: Person, storyId: string) {
  await rows("select public.choose_after_not_published($1, $2, 'refund')", [client.id, storyId]);
  const [request] = await rows<{ id: string }>("select id from public.refund_requests where story_id = $1", [storyId]);
  const lines = await rows<{ paid_fils: number; vat_fils: number }>("select * from private.story_refund_lines($1)", [storyId]);
  const total = lines.reduce((sum, line) => sum + line.paid_fils + line.vat_fils, 0);
  const refunds = await rows<{ id: string }>("select * from public.approve_refund($1, $2, 'OK', $3)", [admin.id, request.id, total]);
  const settle = () =>
    Promise.all(refunds.map(({ id }) => rows("select public.settle_cash_refund($1, $2, 'paid')", [id, `re_${id}`])));
  await Promise.all([settle(), settle()]);
}

test("a cash refund of the first top-up removes the unused reward from both, once", async () => {
  const admin = await newPerson("admin");
  const sara = await join();
  const omar = await join({ invitedBy: sara });
  await topUp(omar, aed(10_000));
  await topUp(sara, aed(10_000));
  const story = await placeStory(omar, admin, aed(2_000), "not_published");
  const [{ fils }] = await rows<{ fils: number }>(
    `select coalesce(sum(cp.available_fils), 0)::bigint as fils from public.credit_parts cp where company_id = $1 and is_referral`, [omar.companyId],
  );
  expect(fils).toBe(aed(500));
  await refundInCash(omar, admin, story);
  for (const person of [sara, omar]) {
    expect(await rewards(person)).toEqual([REWARD, ["referral_remove", aed(500), 0]]);
    await expectHistoryAddsUp(person);
  }
  // The reward itself was never paid out as cash.
  const cash = (await history(omar)).filter(({ type }) => type === "cash_refund");
  expect(cash.map(({ paid_fils, bonus_fils }) => [paid_fils, bonus_fils])).toEqual([[aed(2_000), 0]]);
});

test("a used reward stays used, and one on hold is removed when it comes back", async () => {
  const admin = await newPerson("admin");
  const sara = await join();
  const omar = await join({ invitedBy: sara });
  await topUp(omar, aed(10_000));
  const story = await placeStory(omar, admin, aed(2_000), "not_published");
  // Sara has only the reward: 200 is on hold, 100 is charged, 200 is unused.
  const kept = await hold(sara, aed(200));
  const charged = await hold(sara, aed(100));
  await rows("select public.deduct_hold($1, null)", [charged]);
  await refundInCash(omar, admin, story);
  expect(await rewards(sara)).toEqual([REWARD, ["referral_remove", aed(200), 0]]);
  expect(await parts(sara)).toEqual([[0, aed(200)]]);

  await rows("select public.release_hold($1, null)", [kept]);
  expect(await parts(sara)).toEqual([[0, 0]]);
  expect(await rewards(sara)).toHaveLength(3);
  await expectHistoryAddsUp(sara);
});

test("the overview still adds up with invite rewards", async () => {
  const [o] = await rows<Record<string, number>>("select * from private.overview()");
  expect(o.referral_fils).toBeGreaterThan(0);
  expect(o.referral_removed_fils).toBeGreaterThan(0);
  const [{ owed }] = await rows<{ owed: number }>(
    "select (o.owed_paid_fils + o.owed_bonus_fils) as owed from private.overview() o",
  );
  const { loaded_paid_fils, loaded_bonus_fils, added_fils, removed_fils, used_paid_fils, used_bonus_fils, expired_fils, cash_paid_fils, cash_bonus_fils, referral_fils, referral_removed_fils } = o;
  expect(owed).toBe(
    loaded_paid_fils + loaded_bonus_fils + added_fils - removed_fils - used_paid_fils - used_bonus_fils
      - expired_fils - cash_paid_fils - cash_bonus_fils + referral_fils - referral_removed_fils,
  );
});
