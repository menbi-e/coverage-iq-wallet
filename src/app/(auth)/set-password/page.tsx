import { AuthHeading } from "@/components/auth-heading";
import { ActionForm } from "@/components/form";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireUser } from "@/lib/auth";
import { setPassword } from "../actions";

export const generateMetadata = pageTitle("Set a new password");

export default async function SetPasswordPage() {
  const t = await getT();
  const { profile } = await requireUser();

  return (
    <>
      <AuthHeading title={t("Set a new password")} text={t("For {email}.", { email: profile.email })} />
      <ActionForm
        action={setPassword}
        submitLabel={t("Save new password")}
        pendingLabel={t("Saving...")}
        fields={[
          {
            name: "password",
            label: t("New password"),
            type: "password",
            autoComplete: "new-password",
            hint: t("At least 8 characters."),
          },
        ]}
      />
    </>
  );
}
