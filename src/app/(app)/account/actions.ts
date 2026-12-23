"use server";

import { revalidatePath } from "next/cache";
import { getT } from "@/lib/i18n/server";
import { requireClient, requireUser } from "@/lib/auth";
import { checkName, collectErrors, readText, type FormState } from "@/lib/form";

export async function updateAccount(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getT();
  const { supabase, profile } = await requireUser();
  const values = {
    full_name: readText(formData, "full_name"),
    company_name: readText(formData, "company_name"),
  };
  const fieldErrors = collectErrors({
    full_name: checkName(values.full_name, "full name"),
    company_name: checkName(values.company_name, "company name"),
  }, t);
  if (fieldErrors) return { fieldErrors, values };

  // .single() turns "no row was changed" into an error too.
  const results = await Promise.all([
    supabase
      .from("profiles")
      .update({ full_name: values.full_name })
      .eq("id", profile.id)
      .select("id")
      .single(),
    supabase
      .from("companies")
      .update({ name: values.company_name })
      .eq("id", profile.company.id)
      .select("id")
      .single(),
  ]);

  revalidatePath("/", "layout");
  const failed = results.find((result) => result.error);
  if (failed) {
    console.error("Account update failed", failed.error?.message);
    return { error: t("We couldn't save all your changes. Please try again."), values };
  }
  return { success: t("Your changes are saved."), values };
}

export async function updateEmails(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getT();
  const { supabase, profile } = await requireClient();
  const isOn = (name: string) => formData.get(name) === "on";
  const { error } = await supabase
    .from("profiles")
    .update({
      email_story_updates: isOn("email_story_updates"),
      email_reminders: isOn("email_reminders"),
      email_offers: isOn("email_offers"),
    })
    .eq("id", profile.id)
    .select("id")
    .single();
  revalidatePath("/account");
  if (error) {
    console.error("Email settings update failed", error.message);
    return { error: t("We couldn't save your choices. Please try again.") };
  }
  return { success: t("Your choices are saved.") };
}

export async function setGuide(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getT();
  const { supabase, profile } = await requireClient();
  const { error } = await supabase
    .from("profiles")
    .update({ guide_on: readText(formData, "guide") === "on" })
    .eq("id", profile.id)
    .select("id")
    .single();
  revalidatePath("/", "layout");
  if (error) {
    console.error("Guide setting failed", error.message);
    return { error: t("We couldn't save your choice. Please try again.") };
  }
  return {};
}
