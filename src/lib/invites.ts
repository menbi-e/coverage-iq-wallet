import "server-only";
import { createServiceClient } from "./supabase/service";

export const isInviteCode = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{12}$/.test(value);

/** What an invite link offers. Null when it is wrong, or can't be checked now. */
export async function inviteOffer(code: string) {
  const { data, error } = (await createServiceClient()?.rpc("invite_offer", { p_code: code })) ?? {};
  if (error) console.error("Could not check an invite", error.message);
  return data?.[0] ?? null;
}
