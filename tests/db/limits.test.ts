import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, expect, test, vi } from "vitest";
import { isTooMany } from "@/lib/limits";
import { newPerson, pool, rows } from "./helpers";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
afterAll(() => pool.end());

const count = async (key: string, max = 3) =>
  (await rows<{ ok: boolean }>("select public.count_try($1, $2, 60) as ok", [key, max]))[0].ok;

test("counts exactly, also when many tries come at once, and starts again later", async () => {
  const key = randomUUID();
  const results = await Promise.all(Array.from({ length: 10 }, () => count(key)));
  expect(results.filter(Boolean)).toHaveLength(3);
  expect(await count(randomUUID())).toBe(true);
  await rows("update public.request_counts set ends_at = now() where key = $1", [key]);
  expect(await count(key)).toBe(true);
});

test("the app stops after the limit, per person, and stores no email or address", async () => {
  const email = `${randomUUID()}@example.com`;
  const tries: boolean[] = [];
  for (let i = 0; i < 12; i++) tries.push(await isTooMany("login", `1.2.3.4 ${i % 2 ? email : email.toUpperCase()}`));
  expect(tries).toEqual([...Array(10).fill(false), true, true]);
  expect(await isTooMany("login", `5.6.7.8 ${email}`)).toBe(false);
  expect(await rows("select 1 from public.request_counts where key ilike '%@%' or key like '%1.2.3.4%'")).toEqual([]);
});

test("a missing key or a broken database lets people in", async () => {
  const key = process.env.SUPABASE_SECRET_KEY;
  try {
    process.env.SUPABASE_SECRET_KEY = "wrong";
    expect(await isTooMany("login", "x")).toBe(false);
    delete process.env.SUPABASE_SECRET_KEY;
    expect(await isTooMany("login", "x")).toBe(false);
  } finally {
    process.env.SUPABASE_SECRET_KEY = key;
  }
});

test("promo codes can't be guessed one after another", async () => {
  const signUp = async () => {
    const api = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false },
    });
    await api.auth.signUp({ email: `${randomUUID()}@example.com`, password: randomUUID() });
    return async (code: string) => (await api.rpc("check_promo", { p_code: code }).single<{ problem: string | null }>()).data!.problem;
  };
  const [guesser, other] = [await signUp(), await signUp()];
  const admin = await newPerson("admin");
  const code = `G${randomUUID().slice(0, 8).toUpperCase()}`;
  await rows(
    "select public.save_promo($1, gen_random_uuid(), $2, 'Test', 500, now() - interval '1 day', now() + interval '1 day', 9, 1, true, false, null)",
    [admin.id, code],
  );
  for (let i = 0; i < 20; i++) expect(await guesser(`NOPE${i}`)).toBe("promo_not_found");
  expect(await guesser("NOPE")).toBe("too_many_tries");
  // Not even a right code gives anything away now. Others are not affected.
  expect(await guesser(code)).toBe("too_many_tries");
  expect(await other(code)).toBeNull();
});
