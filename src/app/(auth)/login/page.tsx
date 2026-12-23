import { AuthHeading } from "@/components/auth-heading";
import { ActionForm, Notice } from "@/components/form";
import { TextLink } from "@/components/text-link";
import { getT, pageTitle } from "@/lib/i18n/server";
import { logIn } from "../actions";

export const generateMetadata = pageTitle("Log in");

export default async function LogInPage({ searchParams }: PageProps<"/login">) {
  const t = await getT();
  const { problem } = await searchParams;

  return (
    <>
      <AuthHeading title={t("Log in")} text={t("Welcome back.")} />
      {problem === "link" && (
        <div className="mb-6">
          <Notice tone="error">
            {t("We couldn't log you in with that link. It may be old or already used. If you have confirmed your email, log in below.")}
          </Notice>
        </div>
      )}
      <ActionForm
        action={logIn}
        submitLabel={t("Log in")}
        pendingLabel={t("Logging in...")}
        fields={[
          { name: "email", label: t("Email"), type: "email", autoComplete: "email" },
          { name: "password", label: t("Password"), type: "password", autoComplete: "current-password" },
        ]}
      />
      <div className="mt-6 flex flex-col items-start gap-1 text-muted">
        <TextLink href="/forgot-password">{t("Forgot your password?")}</TextLink>
        <p className="flex flex-wrap items-center gap-x-2">
          {t("New here?")} <TextLink href="/signup">{t("Sign up")}</TextLink>
        </p>
      </div>
    </>
  );
}
