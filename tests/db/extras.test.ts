import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { dubaiMonth, makeStatement, type StatementData } from "@/lib/statement";
import { statementPdf } from "@/lib/statement-pdf";
import { aed } from "../rules";
import { history, hold, newPerson, placeStory, pool, rows, topUp, type Person } from "./helpers";

const connect = (key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!) =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false } });
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const BUCKET = "story-screenshots";

type User = Person & { api: SupabaseClient };
async function signUp(): Promise<User> {
  const api = connect();
  const { data, error } = await api.auth.signUp({
    email: `${randomUUID()}@example.com`, password: randomUUID(),
    options: { data: { full_name: "Test", company_name: "Test Co" } },
  });
  if (error || !data.user) throw error ?? new Error("No user");
  const [{ company_id }] = await rows<{ company_id: string }>("select company_id from public.profiles where id = $1", [data.user.id]);
  return { id: data.user.id, companyId: company_id, api };
}

let alice: User, bob: User, admin: User, service: SupabaseClient;
beforeAll(async () => {
  [alice, bob, admin] = await Promise.all([signUp(), signUp(), signUp()]);
  await rows("update public.profiles set role = 'admin' where id = $1", [admin.id]);
  service = connect(process.env.SUPABASE_SECRET_KEY!);
});
afterAll(() => pool.end());

const save = (storyId: string, reach: number | null, source: string | null, path: string | null, remove = false) =>
  service.rpc("save_story_results", {
    p_admin_id: admin.id, p_story_id: storyId, p_reach: reach, p_source: source, p_screenshot_path: path,
    p_remove_screenshot: remove,
  });

test("only the story's client and admins can open a screenshot", async () => {
  await topUp(alice, aed(10_000));
  const story = await placeStory(alice, admin, aed(1_000), "live");
  const path = `${story}/${randomUUID()}.png`;
  expect((await service.storage.from(BUCKET).upload(path, PNG, { contentType: "image/png" })).error).toBeNull();
  // Before it belongs to a story nobody can open it.
  expect((await alice.api.storage.from(BUCKET).download(path)).data).toBeNull();
  expect((await save(story, 120_000, "Similarweb", path)).error).toBeNull();

  for (const { api } of [alice, admin])
    expect((await (await api.storage.from(BUCKET).download(path)).data!.arrayBuffer()).byteLength).toBe(PNG.length);
  for (const api of [bob.api, connect()]) {
    expect((await api.storage.from(BUCKET).download(path)).data).toBeNull();
    expect((await api.storage.from(BUCKET).createSignedUrl(path, 60)).data).toBeNull();
    expect((await api.storage.from(BUCKET).list(story)).data ?? []).toEqual([]);
  }
  const open = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`);
  expect(open.ok).toBe(false);

  // Not even the owner or an admin can add, replace or delete files from the browser.
  for (const { api } of [alice, bob, admin]) {
    const files = api.storage.from(BUCKET);
    expect((await files.upload(`${story}/${randomUUID()}.png`, PNG, { contentType: "image/png" })).error).not.toBeNull();
    expect((await files.update(path, PNG, { contentType: "image/png" })).error).not.toBeNull();
    await files.remove([path]);
  }
  expect((await alice.api.storage.from(BUCKET).download(path)).data).not.toBeNull();
});

test("the storage takes images up to 4 MB and nothing else", async () => {
  const upload = async (size: number, contentType: string) =>
    (await service.storage.from(BUCKET).upload(`test/${randomUUID()}`, new Uint8Array(size), { contentType })).error;
  expect(await upload(10, "image/webp")).toBeNull();
  expect(await upload(10, "image/svg+xml")).not.toBeNull();
  expect(await upload(10, "application/pdf")).not.toBeNull();
  expect(await upload(4 * 1024 * 1024 + 1, "image/png")).not.toBeNull();
});

test("results need a live story, a source and a file of that story", async () => {
  const requested = await placeStory(alice, admin, aed(100), "requested");
  expect((await save(requested, 10, "x", null)).error?.message).toBe("not_live");
  const story = await placeStory(alice, admin, aed(100), "live");
  for (const [reach, source, path] of [
    [10, null, null], [null, "x", null], [0, "x", null], [10, "  ", null], [null, null, `${requested}/a.png`],
  ] as const) expect((await save(story, reach, source, path)).error?.message).toBe("invalid_results");

  const [one, two] = [`${story}/1.png`, `${story}/2.png`];
  expect((await save(story, 10, "x", one)).data).toBeNull();
  expect((await save(story, 20, "x", null)).data).toBeNull();
  expect((await save(story, 20, "x", two)).data).toBe(one);
  expect((await save(story, null, null, null, true)).data).toBe(two);
  const log = await rows<{ action: string }>(
    "select action from public.audit_log where company_id = $1 and action = 'story_results'", [alice.companyId],
  );
  expect(log).toHaveLength(5);
  const byClient = await service.rpc("save_story_results", {
    p_admin_id: alice.id, p_story_id: story, p_reach: 1, p_source: "x", p_screenshot_path: null, p_remove_screenshot: false,
  });
  expect(byClient.error).not.toBeNull();
});

const month = (offset: number) => {
  const date = new Date(`${dubaiMonth(Date.now())}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
};
async function statement(api: SupabaseClient, companyId: string, which: string) {
  const { data, error } = await api.rpc("statement_data", { p_company_id: companyId, p_month: `${which}-01` });
  if (error) throw error;
  return data as StatementData;
}

test("statements match the history exactly, month after month", async () => {
  const client = await signUp();
  await topUp(client, aed(25_000));
  const live = await placeStory(client, admin, aed(3_333), "live");
  await placeStory(client, admin, aed(1_000), "not_published");
  await placeStory(client, admin, aed(500), "live");
  // Cancelled ones don't count, so this is the third. It gets the discount.
  await placeStory(client, admin, aed(4_000), "live");
  await rows("select public.refund_story($1, gen_random_uuid(), $2, $3, $4, 'Sorry')", [admin.id, live, aed(1_111), aed(3_333)]);
  for (const [direction, fils, ready] of [["add", 777, null], ["remove", 55, null]] as const) {
    const [{ sum }] = await rows<{ sum: number }>("select sum(available_fils)::bigint from public.credit_parts where company_id = $1", [client.companyId]);
    await rows("select public.adjust_credit($1, gen_random_uuid(), $2, $3, $4, $5, 'Test')", [admin.id, client.companyId, direction, fils, ready ?? sum]);
  }
  // Spread it over three months. The history is locked, so only this test's
  // direct database access can do it. One entry is right after midnight in Dubai.
  const entries = await rows<{ id: number }>("select id from public.transactions where company_id = $1 order by id", [client.companyId]);
  const third = Math.ceil(entries.length / 3);
  const db = await pool.connect();
  try {
    await db.query("set session_replication_role = replica");
    for (const [index, { id }] of entries.entries()) {
      const which = month(Math.floor(index / third) - 2);
      const day = index % third === 0 ? "01T00:00:00+04:00" : "15T12:00:00+04:00";
      await db.query("update public.transactions set created_at = $2 where id = $1", [id, `${which}-${day}`]);
    }
  } finally {
    await db.query("set session_replication_role = default");
    db.release();
  }

  const all = await history(client);
  let closing = 0;
  let seen = 0;
  for (const offset of [-3, -2, -1, 0]) {
    const result = makeStatement(await statement(client.api, client.companyId, month(offset)));
    expect(result.opening).toBe(closing);
    closing = result.closing;
    seen += result.entries.length;
    if (offset > -3) expect(result.entries.length).toBeGreaterThan(0);
    const last = all[seen - 1];
    expect(closing).toBe(last ? last.ready_after_fils + last.held_after_fils : 0);
  }
  expect(seen).toBe(all.length);
  const [wallet] = await rows<{ fils: number }>(
    "select sum(available_fils + held_fils)::bigint as fils from public.credit_parts where company_id = $1", [client.companyId],
  );
  expect(closing).toBe(wallet.fils);
  const discounts = await Promise.all([-2, -1, 0].map(async (offset) => (await statement(client.api, client.companyId, month(offset))).discounts_fils));
  expect(discounts.reduce((sum, fils) => sum + fils, 0)).toBe(aed(200));
});

test("nobody gets another client's statement", async () => {
  const now = month(0);
  expect((await statement(alice.api, alice.companyId, now)).lines.length).toBeGreaterThan(0);
  expect(await statement(bob.api, alice.companyId, now)).toEqual({ opening: {}, lines: [], discounts_fils: 0 });
  expect((await connect().rpc("statement_data", { p_company_id: alice.companyId, p_month: `${now}-01` })).error?.code).toBe("42501");
});

/** Asks a real download route, logged in as someone. */
async function open(user: User | null, route: "pdf" | "screenshot", target = "") {
  vi.resetModules();
  vi.doMock("@/lib/auth", () => {
    const who = async () => {
      if (!user) throw new Error("NEXT_REDIRECT");
      return { supabase: user.api, profile: { id: user.id, role: "client", company: { id: user.companyId, name: "Test Co" } } };
    };
    return { requireUser: who, requireClient: who };
  });
  vi.doMock("@/lib/limits", () => ({ isTooMany: async () => false, TOO_MANY: "" }));
  vi.doMock("next/headers", () => ({ cookies: async () => new Map() }));
  if (route === "pdf") {
    const { GET } = await import("@/app/(app)/transactions/statement/pdf/route");
    return GET({ nextUrl: new URL(`http://localhost/x?month=${month(0)}&company=${target}&company_id=${target}`) } as never);
  }
  const { GET } = await import("@/app/(app)/stories/[id]/screenshot/route");
  return GET(new Request("http://localhost/"), { params: Promise.resolve({ id: target }) } as never);
}

test("the download addresses only ever give your own files", async () => {
  const story = await placeStory(alice, admin, aed(100), "live");
  const path = `${story}/${randomUUID()}.png`;
  await service.storage.from(BUCKET).upload(path, PNG, { contentType: "image/png" });
  await save(story, null, null, path);
  const own = await open(alice, "screenshot", story);
  expect([own.status, own.headers.get("content-type"), own.headers.get("cache-control")]).toEqual([200, "image/png", "private, no-store"]);
  expect((await open(bob, "screenshot", story)).status).toBe(404);
  await expect(open(null, "screenshot", story)).rejects.toThrow();

  const [mine, others] = [await open(alice, "pdf"), await open(bob, "pdf", alice.companyId)];
  for (const response of [mine, others]) {
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  }
  const [mineSize, othersSize] = [(await mine.arrayBuffer()).byteLength, (await others.arrayBuffer()).byteLength];
  // Bob asked for Alice's, and got his own empty one.
  expect(othersSize).toBeLessThan(mineSize);
  vi.doUnmock("@/lib/auth");
});

test("a long statement with Arabic becomes a PDF", async () => {
  const client = await signUp();
  await topUp(client, aed(10_000));
  for (let index = 0; index < 30; index++)
    await rows("select public.hold_credit($1, 100, $2, $3)", [client.companyId, `قصة عن العطور (Dubai) ${index}`, client.id]);
  await hold(client, 100);
  const result = makeStatement(await statement(client.api, client.companyId, month(0)));
  const pdf = await statementPdf({ ...result, month: month(0), isRunning: true }, "شركة نور Skin");
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(result.entries).toHaveLength(32);
});

test("badges come from real live stories only", async () => {
  const client = await signUp();
  const counts = async () => (await client.api.rpc("my_badges").single()).data;
  expect(await counts()).toEqual({ live_stories: 0, publication_tiers: [], streak: 0, best_streak: 0 });
  await topUp(client, aed(25_000));
  await placeStory(client, admin, aed(100), "requested");
  await placeStory(client, admin, aed(100), "not_published");
  expect(await counts()).toMatchObject({ live_stories: 0, streak: 0 });

  const stories: string[] = [];
  for (let index = 0; index < 5; index++) stories.push(await placeStory(client, admin, aed(100), "live"));
  const move = (id: string, offset: number) =>
    rows("update public.stories set live_at = $2 where id = $1", [id, `${month(offset)}-01T00:00:00+04:00`]);
  // Three months in a row long ago, then a gap, then last month only.
  for (const [index, offset] of [-8, -7, -6, -1, -1].entries()) await move(stories[index], offset);
  expect(await counts()).toEqual({ live_stories: 5, publication_tiers: ["digital"], streak: 1, best_streak: 3 });
  await move(stories[4], 0);
  expect(await counts()).toMatchObject({ streak: 2, best_streak: 3 });
  await move(stories[3], -6);
  await move(stories[4], -2);
  expect(await counts()).toMatchObject({ streak: 0, best_streak: 3 });
  // Nobody else's stories are counted.
  expect((await bob.api.rpc("my_badges").single()).data).toMatchObject({ live_stories: 0 });
});

test("the client list shows the tier, and clients only see their invite numbers", async () => {
  const client = await signUp();
  await topUp(client, aed(25_000));
  await placeStory(client, admin, aed(12_000), "live");
  const [{ email }] = await rows<{ email: string }>("select email from public.profiles where id = $1", [client.id]);
  expect((await admin.api.rpc("search_clients", { search: email })).data).toMatchObject([{ tier: "silver" }]);
  expect((await newPerson()).id).not.toBe(client.id);

  const { data } = await client.api.rpc("my_invites").single();
  expect(data).toEqual({ invite_code: expect.stringMatching(/^[0-9a-f]{12}$/), joined: 0, rewards_this_year: 0, own_invite: null });
  expect((await client.api.from("referrals").select("*")).data).toEqual([]);
  expect((await client.api.from("companies").select("invite_code")).data).toHaveLength(1);
  const change = await client.api.from("companies").update({ invite_code: "aaaaaaaaaaaa" }).eq("id", client.companyId);
  expect(change.error?.code).toBe("42501");
});
