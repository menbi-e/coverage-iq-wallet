import { ActionForm } from "@/components/form";
import { Sila } from "@/components/sila";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireUser } from "@/lib/auth";
import { updateAccount } from "./actions";
import { GuideSettings } from "./guide-settings";
import { EmailSettings } from "./email-settings";

export const generateMetadata = pageTitle("Account");

export default async function AccountPage() {
  const t = await getT();
  const { supabase, profile } = await requireUser();
  const { data: emails, error } = await supabase
    .from("profiles")
    .select("email_story_updates, email_reminders, email_offers, guide_on")
    .eq("id", profile.id)
    .single();
  if (error) throw new Error(`Could not load email settings: ${error.message}`);

  return (
    <div className="max-w-md">
      <h1 className="text-4xl sm:text-5xl">{t("Account")}</h1>
      <p className="mt-4 mb-10 break-words text-muted">{t.rich("You are logged in as {email}.", { email: <bdi>{profile.email}</bdi> })}</p>
      <div className="mb-10 empty:hidden">
        <Sila page="account" />
      </div>
      <ActionForm
        action={updateAccount}
        submitLabel={t("Save changes")}
        pendingLabel={t("Saving...")}
        fields={[
          {
            name: "full_name",
            label: t("Full name"),
            autoComplete: "name",
            maxLength: 120,
            defaultValue: profile.full_name,
          },
          {
            name: "company_name",
            label: t("Company name"),
            autoComplete: "organization",
            maxLength: 120,
            defaultValue: profile.company.name,
          },
        ]}
      />
      {profile.role === "client" && (
        <section id="emails" className="mt-14 border-t border-line pt-10">
          <h2 className="text-2xl">{t("Emails")}</h2>
          <p className="mt-2 mb-6 text-muted">
            {t("Receipts and refunds are always sent. You find everything else in the app too.")}
          </p>
          <EmailSettings saved={emails} />
        </section>
      )}
      {profile.role === "client" && (
        <section id="guide" className="mt-14 border-t border-line pt-10">
          <h2 className="text-2xl">{t("Sila, your guide")}</h2>
          <p className="mt-2 mb-6 text-muted">
            {emails.guide_on
              ? t("Sila answers your questions and shows a short tip on each page. Everything else works the same without her.")
              : t("Sila is off. Turn her on to ask her questions and see a short tip on each page.")}
          </p>
          <GuideSettings isOn={emails.guide_on} />
        </section>
      )}
    </div>
  );
}
