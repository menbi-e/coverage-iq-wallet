import { execSync } from "node:child_process";

/** Finds the throwaway local Supabase and hands its settings to the tests. */
export default function setup() {
  let output: string;
  try {
    output = execSync("npx --yes supabase status -o env", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    throw new Error("The test database is not running. Start it with: npx supabase start");
  }
  const values = Object.fromEntries(
    [...output.matchAll(/^(\w+)="?([^"\n]*)"?$/gm)].map(([, name, value]) => [name, value]),
  );
  // These tests write a lot of made-up data. Never let them near a real project.
  for (const name of ["DB_URL", "API_URL"]) {
    if (!["127.0.0.1", "localhost"].includes(new URL(values[name]).hostname))
      throw new Error(`${name} is not on this computer`);
  }
  process.env.TEST_DB_URL = values.DB_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = values.API_URL;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = values.PUBLISHABLE_KEY;
  process.env.SUPABASE_SECRET_KEY = values.SECRET_KEY;
  // Made up. The tests never contact Stripe.
  process.env.STRIPE_SECRET_KEY = "sk_test_made_up";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_made_up";
}
