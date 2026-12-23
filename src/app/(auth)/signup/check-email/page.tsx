import { AuthHeading } from "@/components/auth-heading";
import { ButtonLink } from "@/components/button";
import { TextLink } from "@/components/text-link";
import { getT, pageTitle } from "@/lib/i18n/server";

export const generateMetadata = pageTitle("Check your email");

export default async function CheckEmailPage() {
  const t = await getT();
  return (
    <>
      <AuthHeading
        title={t("Check your email")}
        text={t("We sent you a link to confirm your email address. Open it to finish signing up. If you don't see it, look in your spam folder.")}
      />
      <ButtonLink href="/login" className="w-full">
        {t("Go to log in")}
      </ButtonLink>
      <p className="mt-8 text-muted">
        {t("No email? You may already have an account with this address.")}{" "}
        <TextLink href="/forgot-password">{t("Reset your password")}</TextLink>
      </p>
    </>
  );
}
