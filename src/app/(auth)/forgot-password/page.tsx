import { AuthHeading } from "@/components/auth-heading";
import { ActionForm, Notice } from "@/components/form";
import { TextLink } from "@/components/text-link";
import { getT, pageTitle } from "@/lib/i18n/server";
import { sendResetLink } from "../actions";

export const generateMetadata = pageTitle("Forgot password");

export default async function ForgotPasswordPage({ searchParams }: PageProps<"/forgot-password">) {
  const t = await getT();
  const { problem } = await searchParams;

  return (
    <>
      <AuthHeading
        title={t("Forgot your password?")}
        text={t("Enter your email and we'll send you a link to set a new one.")}
      />
      {problem === "link" && (
        <div className="mb-6">
          <Notice tone="error">
            {t("That reset link is old or already used. Ask for a new one below, then open it on this same device.")}
          </Notice>
        </div>
      )}
      <ActionForm
        action={sendResetLink}
        submitLabel={t("Send reset link")}
        pendingLabel={t("Sending...")}
        fields={[{ name: "email", label: t("Email"), type: "email", autoComplete: "email" }]}
      />
      <div className="mt-6">
        <TextLink href="/login">{t("Back to log in")}</TextLink>
      </div>
    </>
  );
}
