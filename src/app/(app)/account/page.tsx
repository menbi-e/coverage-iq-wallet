import type { Metadata } from "next";
import { ActionForm } from "@/components/form";
import { Sila } from "@/components/sila";
import { requireUser } from "@/lib/auth";
import { updateAccount } from "./actions";
import { GuideSettings } from "./guide-settings";
import { EmailSettings } from "./email-settings";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const { supabase, profile } = await requireUser();
  const { data: emails, error } = await supabase
    .from("profiles")
    .select("email_story_updates, email_reminders, email_offers, guide_on")
    .eq("id", profile.id)
    .single();
  if (error) throw new Error(`Could not load email settings: ${error.message}`);

  return (
    <div className="max-w-md">
      <h1 className="text-4xl sm:text-5xl">Account</h1>
      <p className="mt-4 mb-10 break-words text-muted">You are logged in as {profile.email}.</p>
      <div className="mb-10 empty:hidden">
        <Sila page="account" />
      </div>
      <ActionForm
        action={updateAccount}
        submitLabel="Save changes"
        pendingLabel="Saving..."
        fields={[
          {
            name: "full_name",
            label: "Full name",
            autoComplete: "name",
            maxLength: 120,
            defaultValue: profile.full_name,
          },
          {
            name: "company_name",
            label: "Company name",
            autoComplete: "organization",
            maxLength: 120,
            defaultValue: profile.company.name,
          },
        ]}
      />
      {profile.role === "client" && (
        <section className="mt-14 border-t border-line pt-10">
          <h2 className="text-2xl">Emails</h2>
          <p className="mt-2 mb-6 text-muted">
            Receipts and refunds are always sent. You find everything else in the app too.
          </p>
          <EmailSettings saved={emails} />
        </section>
      )}
      {profile.role === "client" && (
        <section id="guide" className="mt-14 border-t border-line pt-10">
          <h2 className="text-2xl">Sila, your guide</h2>
          <p className="mt-2 mb-6 text-muted">
            {emails.guide_on
              ? "Sila shows one short tip per page. Without it everything works the same."
              : "Sila is off. Turn it on to see one short tip per page."}
          </p>
          <GuideSettings isOn={emails.guide_on} />
        </section>
      )}
    </div>
  );
}
