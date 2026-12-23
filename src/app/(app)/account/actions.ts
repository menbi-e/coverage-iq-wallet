"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { checkName, collectErrors, readText, type FormState } from "@/lib/form";

export async function updateAccount(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, profile } = await requireUser();
  const values = {
    full_name: readText(formData, "full_name"),
    company_name: readText(formData, "company_name"),
  };
  const fieldErrors = collectErrors({
    full_name: checkName(values.full_name, "full name"),
    company_name: checkName(values.company_name, "company name"),
  });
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
    return { error: "We couldn't save all your changes. Please try again.", values };
  }
  return { success: "Your changes are saved.", values };
}
