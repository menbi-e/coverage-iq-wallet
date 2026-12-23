import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, test } from "vitest";
import { aed } from "../rules";
import { hold, parts, pool, rows, startTopup, topUp, type Person } from "./helpers";

// These go through the real public API, with the same key the browser has.
const connect = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } },
  );

async function signUp(): Promise<Person & { api: SupabaseClient }> {
  const api = connect();
  const { data, error } = await api.auth.signUp({
    email: `${randomUUID()}@example.com`,
    password: randomUUID(),
    options: { data: { full_name: "Test", company_name: "Test Co" } },
  });
  if (error || !data.user) throw error ?? new Error("No user");
  const [profile] = await rows<{ company_id: string }>(
    "select company_id from public.profiles where id = $1", [data.user.id],
  );
  return { id: data.user.id, companyId: profile.company_id, api };
}

const TABLES = ["topups", "credit_parts", "transactions", "stories", "refund_requests", "notifications"];
let alice: Awaited<ReturnType<typeof signUp>>;
let bob: Awaited<ReturnType<typeof signUp>>;
let admin: Awaited<ReturnType<typeof signUp>>;
let aliceHold: string;
let aliceStory: string;
let aliceDraft: string;

beforeAll(async () => {
  [alice, bob, admin] = await Promise.all([signUp(), signUp(), signUp()]);
  await rows("update public.profiles set role = 'admin' where id = $1", [admin.id]);
  await topUp(alice, aed(25_000));
  aliceHold = await hold(alice, aed(5_000));

  // One story the outlet didn't publish, with a refund request, and one draft.
  const request = async (name: string) => {
    const [story] = await rows<{ id: string }>(
      `select s.id from public.publications p, public.request_story(
         $1, gen_random_uuid(), p.id, 'Secret plan', 'x', null, null, null, p.price_fils) s
       where p.name = $2`,
      [alice.id, name],
    );
    return story.id;
  };
  aliceStory = await request("Lovin Dubai");
  await rows("select public.advance_story($1, $2, 'pitching')", [admin.id, aliceStory]);
  await rows("select public.close_story($1, $2, 'outlet', 'No space')", [admin.id, aliceStory]);
  await rows("select public.choose_after_not_published($1, $2, 'refund')", [alice.id, aliceStory]);
  const bigHold = await hold(alice, aed(21_000));
  aliceDraft = await request("The National");
  await rows("select public.release_hold($1, null)", [bigHold]);
});
afterAll(() => pool.end());

test("clients read their own wallet and nobody else's", async () => {
  for (const table of TABLES) {
    const own = await alice.api.from(table).select("company_id");
    expect(own.error).toBeNull();
    expect(own.data!.length).toBeGreaterThan(0);
    expect(own.data!.every((row) => row.company_id === alice.companyId)).toBe(true);
    const other = await bob.api.from(table).select("*").eq("company_id", alice.companyId);
    expect(other.data).toEqual([]);
  }
  const { data: aliceWallet } = await alice.api.rpc("my_wallet").single();
  expect(aliceWallet).toMatchObject({ ready_fils: aed(22_000), held_fils: aed(5_000), is_first_topup: false });
  const { data: bobWallet } = await bob.api.rpc("my_wallet").single();
  expect(bobWallet).toMatchObject({ ready_fils: 0, held_fils: 0, is_first_topup: true });
});

test("visitors who aren't logged in get nothing", async () => {
  for (const table of [...TABLES, "settings", "publications", "holds", "hold_parts"])
    expect((await connect().from(table).select("*")).error?.code).toBe("42501");
  for (const name of ["my_wallet", "my_story_terms", "stories_needing_action", "search_stories"])
    expect((await connect().rpc(name)).error?.code).toBe("42501");
});

test("no logged-in user can write to a wallet table, not even an admin", async () => {
  const before = await parts(alice);
  for (const { api } of [alice, bob, admin]) {
    for (const [table, column, value] of [
      ...[...TABLES, "holds"].map((name) => [name, "company_id", alice.companyId]),
      ["hold_parts", "hold_id", aliceHold],
      ["publications", "id", randomUUID()],
    ]) {
      const results = await Promise.all([
        api.from(table).insert({ [column]: value } as never),
        api.from(table).update({ [column]: randomUUID() } as never).eq(column, value),
        api.from(table).delete().eq(column, value),
      ]);
      for (const { error } of results) expect(error?.code).toBe("42501");
    }
  }
  expect(await parts(alice)).toEqual(before);
});

test("no logged-in user can call a function that changes a balance", async () => {
  const before = await parts(alice);
  const topup = await startTopup(alice, aed(10_000));
  const calls: [string, Record<string, unknown>][] = [
    ["start_topup", { p_user_id: alice.id, p_credit_fils: aed(10_000), p_expected_total_fils: aed(10_500) }],
    ["link_topup_checkout", { p_topup_id: topup.id, p_session_id: "cs_x" }],
    ["set_topup_status", { p_topup_id: topup.id, p_status: "failed" }],
    ["add_topup", {
      p_topup_id: topup.id, p_session_id: topup.sessionId, p_payment_intent_id: "pi_x",
      p_paid_fils: topup.total_fils, p_currency: "aed",
    }],
    ["hold_credit", { p_company_id: alice.companyId, p_amount_fils: 1, p_description: "x", p_created_by: alice.id }],
    ["release_hold", { p_hold_id: aliceHold, p_created_by: alice.id }],
    ["deduct_hold", { p_hold_id: aliceHold, p_created_by: alice.id }],
    ["refund_deduction", { p_hold_id: aliceHold, p_reason: "x", p_admin_id: admin.id }],
    ["expire_credit", {}],
    ["request_story", {
      p_user_id: alice.id, p_story_id: randomUUID(), p_publication_id: randomUUID(), p_title: "x",
      p_description: "x", p_files_url: null, p_included_item: null, p_replaces_story_id: null,
      p_expected_charge_fils: 1,
    }],
    ["delete_draft", { p_user_id: alice.id, p_story_id: aliceDraft }],
    ["cancel_story", { p_user_id: alice.id, p_story_id: aliceStory }],
    ["choose_after_not_published", { p_user_id: alice.id, p_story_id: aliceStory, p_choice: "refund" }],
    ["advance_story", { p_admin_id: admin.id, p_story_id: aliceStory, p_to: "live", p_live_url: "https://a.com" }],
    ["close_story", { p_admin_id: admin.id, p_story_id: aliceStory, p_ended_by: "agency", p_reason: "x" }],
    ["handle_refund_request", { p_admin_id: admin.id, p_request_id: randomUUID(), p_note: "x" }],
  ];
  for (const { api } of [alice, bob, admin, { api: connect() }])
    for (const [name, args] of calls)
      expect([name, (await api.rpc(name, args)).error?.code]).toEqual([name, "42501"]);
  expect(await parts(alice)).toEqual(before);

  // Every function the API can reach is either on that list or only reads.
  const reachable = await rows<{ proname: string }>(
    `select proname from pg_proc where pronamespace = 'public'::regnamespace
     and has_function_privilege('authenticated', oid, 'execute') order by proname`,
  );
  expect(reachable.map((row) => row.proname)).toEqual([
    "my_story_terms", "my_wallet", "search_clients", "search_stories", "stories_needing_action",
  ]);
});

test("clients read the money rules, and only admins change them", async () => {
  const read = () => bob.api.from("settings").select("expiry_warning_days").single();
  expect((await read()).data).toEqual({ expiry_warning_days: 30 });
  expect((await bob.api.from("settings").update({ vat_bps: 0 }).eq("id", true).select()).data).toEqual([]);
  // Same value, so other tests running now aren't affected.
  const change = await admin.api.from("settings").update({ expiry_warning_days: 30 }).eq("id", true).select();
  expect(change.data).toHaveLength(1);
  expect((await admin.api.from("settings").delete().eq("id", true)).error?.code).toBe("42501");
});

test("admins see balances and the low-balance flag, clients get no list", async () => {
  const find = async (person: Person) => {
    const [profile] = await rows<{ email: string }>("select email from public.profiles where id = $1", [person.id]);
    return (await admin.api.rpc("search_clients", { search: profile.email })).data;
  };
  expect(await find(alice)).toMatchObject([{ ready_fils: aed(22_000), held_fils: aed(5_000), is_low: false }]);
  expect(await find(bob)).toMatchObject([{ ready_fils: 0, held_fils: 0, is_low: true }]);
  expect((await alice.api.rpc("search_clients")).data).toEqual([]);
});

test("one client can't find another's stories, and admins don't see drafts", async () => {
  const search = { search: "Secret plan" };
  expect((await bob.api.from("stories").select("*").eq("id", aliceStory)).data).toEqual([]);
  expect((await bob.api.rpc("search_stories", search)).data).toEqual([]);
  expect((await alice.api.rpc("search_stories", search)).data).toEqual([]);
  expect((await alice.api.rpc("stories_needing_action")).data).toEqual([]);

  const seen = await admin.api.from("stories").select("id").eq("company_id", alice.companyId);
  expect(seen.data).toEqual([{ id: aliceStory }]);
  const found = await admin.api.rpc("search_stories", search);
  expect(found.data.map((story: { id: string }) => story.id)).toContain(aliceStory);
  expect(found.data.map((story: { id: string }) => story.id)).not.toContain(aliceDraft);
  const todo = (await admin.api.rpc("stories_needing_action")).data;
  expect(todo).toContainEqual(expect.objectContaining({ story_id: aliceStory, action: "refund" }));
});

test("clients only mark their own notifications as read, and can't change them", async () => {
  const read = { read_at: new Date().toISOString() };
  const own = (api: SupabaseClient) =>
    api.from("notifications").update(read).eq("company_id", alice.companyId).select("id");
  expect((await own(bob.api)).data).toEqual([]);
  expect((await own(admin.api)).data).toEqual([]);
  expect((await own(alice.api)).data!.length).toBeGreaterThan(0);
  const change = await alice.api.from("notifications").update({ amount_fils: 1 }).eq("company_id", alice.companyId);
  expect(change.error?.code).toBe("42501");
});

test("hidden publications are hidden from clients", async () => {
  const name = `Test ${randomUUID()}`;
  await rows(
    `insert into public.publications
       (name, tier, price_fils, turnaround_days, audience, sectors, markets, languages, is_active)
     values ($1, 'digital', 100, 5, 'Test', '{Test}', '{UAE}', '{English}', false)`, [name],
  );
  expect((await alice.api.from("publications").select("id").eq("name", name)).data).toEqual([]);
  expect((await admin.api.from("publications").select("id").eq("name", name)).data).toHaveLength(1);
});
