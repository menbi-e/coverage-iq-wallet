"use server";

import { revalidatePath } from "next/cache";
import { isLang } from "@/lib/i18n";
import { markJustChosen, saveLanguage, setLanguageCookie } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

/** The switch in the header, for visitors and clients. Admins stay in English. */
export async function switchLanguage(formData: FormData) {
  const lang = formData.get("language");
  if (!isLang(lang)) return;
  const supabase = await createClient();
  const { data: auth } = (await supabase?.auth.getClaims()) ?? {};
  if (supabase && auth?.claims) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", auth.claims.sub)
      .maybeSingle();
    if (profile?.role === "admin") return;
    await saveLanguage(supabase, auth.claims.sub, lang);
  } else {
    await markJustChosen();
  }
  await setLanguageCookie(lang);
  revalidatePath("/", "layout");
}
