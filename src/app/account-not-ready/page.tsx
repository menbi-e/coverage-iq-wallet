import { LogOutButton } from "@/components/log-out-button";
import { MessagePage } from "@/components/message-page";
import { getT, pageTitle } from "@/lib/i18n/server";

export const generateMetadata = pageTitle("Account not ready");

/** Shown when a login exists but has no profile in the database. */
export default async function AccountNotReadyPage() {
  const t = await getT();
  return (
    <MessagePage
      title={t("Your account isn't ready.")}
      text={t("We couldn't find your company details. Please contact your agency, or log out and use another account.")}
    >
      <LogOutButton variant="outline" />
    </MessagePage>
  );
}
