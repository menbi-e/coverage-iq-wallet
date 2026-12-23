"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authErrorMessage, NOT_CONNECTED } from "@/lib/auth-errors";
import {
  checkEmail,
  checkName,
  checkNewPassword,
  collectErrors,
  readPassword,
  readText,
  type FormState,
} from "@/lib/form";
import { applyLanguage, getT } from "@/lib/i18n/server";
import { isInviteCode } from "@/lib/invites";
import { isTooMany, TOO_MANY, visitorAddress } from "@/lib/limits";
import { createClient } from "@/lib/supabase/server";

/** Where email links come back to. Supabase only accepts addresses you allow. */
async function confirmUrl(next: "/home" | "/set-password") {
  const origin = (await headers()).get("origin") ?? "";
  return `${origin}/auth/confirm?next=${next}`;
}

export async function signUp(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getT();
  const values = {
    full_name: readText(formData, "full_name"),
    company_name: readText(formData, "company_name"),
    email: readText(formData, "email"),
  };
  const password = readPassword(formData);

  const fieldErrors = collectErrors({
    full_name: checkName(values.full_name, "full name"),
    company_name: checkName(values.company_name, "company name"),
    email: checkEmail(values.email),
    password: checkNewPassword(password),
  }, t);
  if (fieldErrors) return { fieldErrors, values };

  const supabase = await createClient();
  if (!supabase) return { error: t(NOT_CONNECTED), values };

  if (await isTooMany("signup", await visitorAddress())) return { error: t(TOO_MANY), values };

  // The database checks the code itself. A wrong one never stops the sign-up.
  const inviteCode = readText(formData, "invite_code");
  const { data, error } = await supabase.auth.signUp({
    email: values.email,
    password,
    options: {
      data: {
        full_name: values.full_name,
        company_name: values.company_name,
        language: t.lang,
        ...(isInviteCode(inviteCode) && { invite_code: inviteCode }),
      },
      emailRedirectTo: await confirmUrl("/home"),
    },
  });
  if (error) return { error: t(authErrorMessage(error)), values };

  // There is a session straight away only if email confirmation is turned off.
  if (data.session) await applyLanguage(supabase);
  redirect(data.session ? "/home" : "/signup/check-email");
}

export async function logIn(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getT();
  const values = { email: readText(formData, "email") };
  const password = readPassword(formData);

  const fieldErrors = collectErrors({
    email: checkEmail(values.email),
    password: password ? undefined : "Please enter your password.",
  }, t);
  if (fieldErrors) return { fieldErrors, values };

  const supabase = await createClient();
  if (!supabase) return { error: t(NOT_CONNECTED), values };

  const address = await visitorAddress();
  if (
    (await isTooMany("login", `${address} ${values.email}`)) ||
    (await isTooMany("login_address", address))
  )
    return { error: t(TOO_MANY), values };

  const { error } = await supabase.auth.signInWithPassword({
    email: values.email,
    password,
  });
  if (error) return { error: t(authErrorMessage(error)), values };

  await applyLanguage(supabase);
  // Admins are sent on to /admin from there.
  redirect("/home");
}

export async function sendResetLink(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getT();
  const values = { email: readText(formData, "email") };
  const fieldErrors = collectErrors({ email: checkEmail(values.email) }, t);
  if (fieldErrors) return { fieldErrors, values };

  const supabase = await createClient();
  if (!supabase) return { error: t(NOT_CONNECTED), values };

  if (
    (await isTooMany("reset_address", await visitorAddress())) ||
    (await isTooMany("reset_email", values.email))
  )
    return { error: t(TOO_MANY), values };

  const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
    redirectTo: await confirmUrl("/set-password"),
  });
  if (error) return { error: t(authErrorMessage(error)), values };

  // Same answer whether or not the account exists, so nobody can test emails.
  return {
    success: t(
      "If there is an account with this email, a reset link is on its way. Check your spam folder too.",
    ),
    values,
  };
}

export async function setPassword(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getT();
  const password = readPassword(formData);
  const fieldErrors = collectErrors({ password: checkNewPassword(password) }, t);
  if (fieldErrors) return { fieldErrors };

  const supabase = await createClient();
  if (!supabase) return { error: t(NOT_CONNECTED) };

  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/forgot-password?problem=link");

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: t(authErrorMessage(error)) };
  redirect("/home");
}

export async function logOut() {
  const supabase = await createClient();
  // Only this device. Other devices stay logged in.
  await supabase?.auth.signOut({ scope: "local" });
  revalidatePath("/", "layout");
  redirect("/login");
}
