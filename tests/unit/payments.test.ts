import { afterEach, beforeEach, expect, test, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:1");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "x");
  vi.stubEnv("SUPABASE_SECRET_KEY", "x");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "x");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const load = async () => (await import("@/lib/payments")).getPayments();

test("works with a test key", async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  expect(await load()).not.toBeNull();
});

test("refuses a live key and never prints it", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  for (const key of ["sk_live_private", "rk_live_private", "private"]) {
    vi.stubEnv("STRIPE_SECRET_KEY", key);
    expect(await load()).toBeNull();
  }
  expect(log).toHaveBeenCalled();
  expect(JSON.stringify(log.mock.calls)).not.toContain("private");
});

test("stays off when the webhook secret is missing", async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
  expect(await load()).toBeNull();
});
