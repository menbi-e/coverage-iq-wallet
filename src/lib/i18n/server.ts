import "server-only";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { cache } from "react";
import type { createClient } from "../supabase/server";
import { ARABIC } from "./arabic";
import { EN, isLang, type Lang, type Phrase } from "./index";

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;

const LANGUAGE = "language";
/** Set when a visitor uses the switch, so logging in keeps what they just chose. */
const JUST_CHOSEN = "language_chosen";
const YEAR = 365 * 24 * 3600;

export const getLang = cache(async (): Promise<Lang> => {
  const value = (await cookies()).get(LANGUAGE)?.value;
  return isLang(value) ? value : "en";
});

export const translator = (lang: Lang) => (lang === "ar" ? ARABIC : EN);

export const getT = cache(async () => translator(await getLang()));

/** For a page: export const generateMetadata = pageTitle("Log in"); */
export const pageTitle = (title: Phrase) => async (): Promise<Metadata> => ({ title: (await getT())(title) });

/** Only in actions and routes. Pages can't set cookies. */
export async function setLanguageCookie(lang: Lang) {
  (await cookies()).set(LANGUAGE, lang, { path: "/", maxAge: YEAR, sameSite: "lax", httpOnly: true });
}

export async function markJustChosen() {
  (await cookies()).set(JUST_CHOSEN, "1", { path: "/", sameSite: "lax", httpOnly: true });
}

/** Saves the choice with the person, for other devices and for emails. */
export async function saveLanguage(supabase: Supabase, userId: string, lang: Lang) {
  const [profile, auth] = await Promise.all([
    supabase.from("profiles").update({ language: lang }).eq("id", userId),
    // For the emails Supabase sends itself, like a new password link.
    supabase.auth.updateUser({ data: { language: lang } }),
  ]);
  const error = profile.error ?? auth.error;
  if (error) console.error("Could not save the language", error.message);
}

/**
 * Right after logging in: use the language this client chose before, or save the
 * one they just chose. Admins always get English. It never stops a login.
 */
export async function applyLanguage(supabase: Supabase, { ignoreDevice = false } = {}) {
  const jar = await cookies();
  const isJustChosen = jar.has(JUST_CHOSEN) && !ignoreDevice;
  jar.delete(JUST_CHOSEN);
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return;
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role, language")
    .eq("id", auth.claims.sub)
    .maybeSingle();
  if (error) console.error("Could not read the language", error.message);
  if (!profile) return;
  if (profile.role === "admin") return setLanguageCookie("en");

  const onDevice = jar.get(LANGUAGE)?.value;
  // Chosen while signing up, maybe on another device than the email was opened on.
  const atSignUp = auth.claims.user_metadata?.language;
  const lang = [isJustChosen && onDevice, profile.language, atSignUp, onDevice].find(isLang);
  if (!lang) return;
  await setLanguageCookie(lang);
  if (lang !== profile.language) await saveLanguage(supabase, auth.claims.sub, lang);
}
