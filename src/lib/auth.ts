import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "./supabase/server";

/** The logged-in user, checked on the server. Sends everyone else to log in. */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data: auth } = (await supabase?.auth.getClaims()) ?? {};
  if (!supabase || !auth?.claims) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, role, language, guide_on, company:companies!inner(id, name)")
    .eq("id", auth.claims.sub)
    .maybeSingle();

  if (error) throw new Error(`Could not load profile: ${error.message}`);
  if (!profile) redirect("/account-not-ready");
  return { supabase, profile };
});

/** Admins only. The role is read from the database on every request. */
export async function requireAdmin() {
  const user = await requireUser();
  if (user.profile.role !== "admin") redirect("/home");
  return user;
}

/** Clients only. Admins have no wallet and go to their own start page. */
export async function requireClient() {
  const user = await requireUser();
  if (user.profile.role !== "client") redirect("/admin");
  return user;
}
