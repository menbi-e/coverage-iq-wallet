import { AuthHeading } from "@/components/auth-heading";
import { ActionForm } from "@/components/form";
import { TextLink } from "@/components/text-link";
import { getT, pageTitle } from "@/lib/i18n/server";
import { inviteOffer, isInviteCode } from "@/lib/invites";

import { signUp } from "../actions";

export const generateMetadata = pageTitle("Sign up");

export default async function SignUpPage({ searchParams }: PageProps<"/signup">) {
  const t = await getT();
  const { ref } = await searchParams;
  const code = isInviteCode(ref) ? ref : null;
  const offer = code && (await inviteOffer(code));
  return (
    <>
      <AuthHeading title={t("Sign up")} text={t("Create an account for your company. It takes about a minute.")} />
      {offer && (
        <p className="mb-8 border border-accent bg-white p-4">
          {t(
            "You were invited. If your company is new to us and your first top-up is {min} or more, you get {reward} of bonus credit.",
            { min: t.aed(offer.min_topup_fils), reward: t.aed(offer.reward_fils) },
          )}
        </p>
      )}
      <ActionForm
        action={signUp}
        submitLabel={t("Create account")}
        pendingLabel={t("Creating your account...")}
        fields={[
          { name: "full_name", label: t("Full name"), autoComplete: "name", maxLength: 120 },
          { name: "company_name", label: t("Company name"), autoComplete: "organization", maxLength: 120 },
          { name: "email", label: t("Email"), type: "email", autoComplete: "email" },
          {
            name: "password",
            label: t("Password"),
            type: "password",
            autoComplete: "new-password",
            hint: t("At least 8 characters."),
          },
        ]}
      >
        {offer && <input type="hidden" name="invite_code" value={code} />}
      </ActionForm>
      <p className="mt-8 flex flex-wrap items-center gap-x-2 text-muted">
        {t("Already have an account?")} <TextLink href="/login">{t("Log in")}</TextLink>
      </p>
    </>
  );
}
