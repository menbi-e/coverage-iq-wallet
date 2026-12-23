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
const ADMIN_TABLES = ["audit_log", "adjustments", "story_refunds", "cash_refunds", "promo_codes", "referrals"];
let alice: Awaited<ReturnType<typeof signUp>>;
let bob: Awaited<ReturnType<typeof signUp>>;
let admin: Awaited<ReturnType<typeof signUp>>;
let aliceHold: string;
let aliceStory: string;
let aliceDraft: string;
let aliceRequest: string;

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
  [{ id: aliceRequest }] = await rows<{ id: string }>(
    "select id from public.refund_requests where story_id = $1", [aliceStory],
  );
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
  for (const table of [...TABLES, "settings", "publications", "holds", "hold_parts", ...ADMIN_TABLES])
    expect((await connect().from(table).select("*")).error?.code).toBe("42501");
  for (const name of ["my_wallet", "my_story_terms", "stories_needing_action", "search_stories", "admin_overview", "clients_running_low", "my_offers", "my_nudges", "my_invites", "my_badges", "my_next_discounts"])
    expect((await connect().rpc(name)).error?.code).toBe("42501");
});

test("no logged-in user can write to a wallet table, not even an admin", async () => {
  const before = await parts(alice);
  for (const { api } of [alice, bob, admin]) {
    for (const [table, column, value] of [
      ...[...TABLES, "holds"].map((name) => [name, "company_id", alice.companyId]),
      ["hold_parts", "hold_id", aliceHold],
      ["publications", "id", randomUUID()],
      ...ADMIN_TABLES.map((name) => [name, "created_at", "2020-01-01"]),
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
    ["request_plan", { p_user_id: alice.id, p_budget_fils: 1, p_stories: [] }],
    ["delete_draft", { p_user_id: alice.id, p_story_id: aliceDraft }],
    ["cancel_story", { p_user_id: alice.id, p_story_id: aliceStory }],
    ["choose_after_not_published", { p_user_id: alice.id, p_story_id: aliceStory, p_choice: "refund" }],
    ["advance_story", { p_admin_id: admin.id, p_story_id: aliceStory, p_to: "live", p_live_url: "https://a.com" }],
    ["close_story", { p_admin_id: admin.id, p_story_id: aliceStory, p_ended_by: "agency", p_reason: "x" }],
    ["refund_story", {
      p_admin_id: admin.id, p_refund_id: randomUUID(), p_story_id: aliceStory, p_amount_fils: 1,
      p_expected_left_fils: 1, p_reason: "x",
    }],
    ["adjust_credit", {
      p_admin_id: admin.id, p_adjustment_id: randomUUID(), p_company_id: alice.companyId,
      p_direction: "add", p_amount_fils: 1, p_expected_ready_fils: 1, p_reason: "x",
    }],
    ["log_story", {
      p_admin_id: admin.id, p_story_id: randomUUID(), p_company_id: alice.companyId,
      p_publication_id: randomUUID(), p_title: "x", p_description: "x", p_included_item: null,
      p_price_fils: 1, p_price_reason: "x", p_status: "live", p_live_url: "https://a.com",
      p_expected_charge_fils: 1,
    }],
    ["approve_refund", { p_admin_id: admin.id, p_request_id: aliceRequest, p_note: "x", p_expected_total_fils: 1 }],
    ["decline_refund", { p_admin_id: admin.id, p_request_id: aliceRequest, p_note: "x" }],
    ["settle_cash_refund", { p_cash_refund_id: randomUUID(), p_stripe_refund_id: "re_x", p_status: "paid" }],
    ["save_publication", {
      p_admin_id: admin.id, p_publication_id: randomUUID(), p_name: "x", p_tier: "digital", p_price_fils: 1,
      p_turnaround_days: 1, p_audience: "x", p_sectors: ["x"], p_markets: ["x"], p_languages: ["x"],
      p_is_active: true, p_reason: "x",
    }],
    ["save_promo", {
      p_admin_id: admin.id, p_promo_id: randomUUID(), p_code: "FREE100", p_title: "x", p_percent_bps: 1000,
      p_starts_at: "2020-01-01", p_ends_at: "2090-01-01", p_max_uses: 1, p_max_uses_per_client: 1,
      p_is_active: true, p_is_offer: false, p_reason: null,
    }],
    ["save_nudge", {
      p_admin_id: admin.id, p_kind: "low_balance", p_version: 1, p_is_on: true, p_title: "x", p_body: "x", p_reason: "x",
    }],
    ["invite_offer", { p_code: "x" }],
    ["save_story_results", {
      p_admin_id: admin.id, p_story_id: aliceStory, p_reach: 1, p_source: "x", p_screenshot_path: null,
      p_remove_screenshot: false,
    }],
    ["count_try", { p_key: "x", p_max: 1, p_seconds: 1 }],
    ["run_nudges", {}],
    ["emails_due", {}],
    ["claim_email", {}],
    ["email_language", { p_email_id: 1 }],
    ["finish_email", { p_email_id: 1, p_outcome: "sent" }],
    ["set_email_connection", { p_error: null }],
    ["update_rules", { p_admin_id: admin.id, p_version: 1, p_changes: { vat_bps: 0 }, p_reason: "x" }],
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
    "admin_giveaways", "admin_overview", "check_promo", "client_rewards", "client_story_terms",
    "clients_running_low", "email_health", "my_badges", "my_invites", "my_next_discounts", "my_nudges", "my_offers", "my_refund_preview", "my_story_terms",
    "my_wallet", "promo_uses", "refund_invite_credit", "refund_request_lines", "search_clients", "search_stories",
    "statement_data", "stories_needing_action",
  ]);
});

test("everyone reads the money rules, and nobody changes them through the API", async () => {
  const read = () => bob.api.from("settings").select("expiry_warning_days").single();
  expect((await read()).data).toEqual({ expiry_warning_days: 30 });
  for (const { api } of [bob, admin])
    expect((await api.from("settings").update({ vat_bps: 0 }).eq("id", true)).error?.code).toBe("42501");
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
  expect(await find(alice)).toMatchObject([{ tier: null }]);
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

test("the admin pages' numbers and the audit log are empty for clients", async () => {
  const calls: [string, Record<string, unknown>][] = [
    ["admin_overview", {}], ["clients_running_low", {}],
    ["client_story_terms", { p_company_id: alice.companyId }],
    ["refund_request_lines", { p_request_id: aliceRequest }],
    ["admin_giveaways", {}], ["email_health", {}],
  ];
  for (const [name, args] of calls) {
    expect([name, (await alice.api.rpc(name, args)).data]).toEqual([name, []]);
    expect((await admin.api.rpc(name, args)).data.length).toBeGreaterThan(0);
  }
  expect((await alice.api.from("audit_log").select("*")).data).toEqual([]);
  const log = await admin.api.from("audit_log").select("action, reason").eq("company_id", alice.companyId);
  expect(log.data).toContainEqual({ action: "story_closed", reason: "No space" });
});

test("clients can't make codes, change tiers or see other clients' rewards", async () => {
  const [{ id: promoId }] = await rows<{ id: string }>(
    `insert into public.promo_codes (id, code, title, percent_bps, starts_at, ends_at, max_uses, max_uses_per_client)
     values (gen_random_uuid(), 'S' || upper(substr(md5(random()::text), 1, 8)), 'Secret', 1000, now(), now() + interval '1 day', 5, 1) returning id`,
  );
  const denied = async (...writes: PromiseLike<{ error: { code: string } | null }>[]) => {
    for (const write of writes) expect((await write).error?.code).toBe("42501");
  };
  for (const { api } of [alice, admin])
    await denied(
      api.from("promo_codes").insert({ code: "MINE99", title: "x", percent_bps: 1000, starts_at: "2020-01-01", ends_at: "2090-01-01", max_uses: 9, max_uses_per_client: 9 }),
      api.from("promo_codes").update({ percent_bps: 1000 }).eq("id", promoId),
      api.from("promo_codes").delete().eq("id", promoId),
      api.from("nudge_messages").update({ title: "x" }).eq("kind", "low_balance"),
      api.from("settings").update({ silver_from_fils: 1 }).eq("id", true),
      api.from("stories").update({ free_feature_tier: "silver", charge_fils: 0 }).eq("id", aliceStory),
      api.from("emails").select("*"),
      api.from("job_state").select("*"),
      api.from("request_counts").select("*"),
      api.from("profiles").update({ role: "admin" }).eq("id", alice.id),
    );

  const rewards = async (api: SupabaseClient, companyId: string) =>
    (await api.rpc("client_rewards", { p_company_id: companyId })).data.length;
  expect(await rewards(alice.api, alice.companyId)).toBe(3);
  expect(await rewards(admin.api, alice.companyId)).toBe(3);
  expect(await rewards(bob.api, alice.companyId)).toBe(0);
  expect((await bob.api.rpc("my_refund_preview", { p_story_id: aliceStory })).data).toEqual([{ paid_fils: 0, vat_fils: 0, bonus_fils: 0 }]);
  expect((await alice.api.from("nudge_messages").select("*")).data).toEqual([]);
  expect((await admin.api.from("nudge_messages").select("*")).data).toHaveLength(4);
  expect((await alice.api.rpc("promo_uses")).data).toEqual([]);
  // The home page only gets codes that are shown as offers.
  expect(JSON.stringify((await alice.api.rpc("my_offers")).data)).not.toContain("Secret");
});

test("clients change their own email choices only", async () => {
  const change = (api: SupabaseClient, id: string) =>
    api.from("profiles").update({ email_offers: false }).eq("id", id).select("id");
  expect((await change(alice.api, alice.id)).data).toHaveLength(1);
  expect((await change(bob.api, alice.id)).data).toEqual([]);
});

test("each person turns only their own guide off, and discounts count only own stories", async () => {
  const read = () => rows("select id, guide_on from public.profiles where id = any($1) order by id = $2", [[alice.id, bob.id], bob.id]);
  expect((await alice.api.from("profiles").update({ guide_on: false }).eq("id", bob.id).select("id")).data).toEqual([]);
  expect((await alice.api.from("profiles").update({ guide_on: false }).eq("id", alice.id).select("id")).data).toHaveLength(1);
  expect(await read()).toEqual([{ id: alice.id, guide_on: false }, { id: bob.id, guide_on: true }]);
  expect((await alice.api.from("profiles").update({ guide_on: true, role: "admin" } as never).eq("id", alice.id)).error?.code).toBe("42501");
  expect((await bob.api.rpc("my_next_discounts")).data).toEqual([0, 0, 500, 500, 500]);
});

test("each client changes only their own language, to one we have, and never their role", async () => {
  const set = (api: SupabaseClient, id: string, values: object) => api.from("profiles").update(values).eq("id", id).select("id");
  const read = () => rows("select language from public.profiles where id = any($1) order by id = $2", [[alice.id, bob.id], bob.id]);
  expect((await set(alice.api, alice.id, { language: "ar" })).data).toHaveLength(1);
  expect((await set(alice.api, bob.id, { language: "ar" })).data).toEqual([]);
  expect((await set(alice.api, alice.id, { language: "fr" })).error?.code).toBe("23514");
  expect((await set(alice.api, alice.id, { language: "en", role: "admin" })).error?.code).toBe("42501");
  expect(await read()).toEqual([{ language: "ar" }, { language: null }]);
});
