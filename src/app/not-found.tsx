import { ButtonLink } from "@/components/button";
import { MessagePage } from "@/components/message-page";
import { getT, pageTitle } from "@/lib/i18n/server";

export const generateMetadata = pageTitle("Page not found");

export default async function NotFound() {
  const t = await getT();
  return (
    <MessagePage
      title={t("We can't find that page.")}
      text={t("The link may be old or mistyped. Let's get you back on track.")}
    >
      <ButtonLink href="/">{t("Go to the start page")}</ButtonLink>
    </MessagePage>
  );
}
