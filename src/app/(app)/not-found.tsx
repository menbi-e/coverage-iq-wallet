import { ButtonLink } from "@/components/button";
import { getT } from "@/lib/i18n/server";

/** Inside the app the menu stays, so this has no header of its own. */
export default async function NotFound() {
  const t = await getT();
  return (
    <div className="flex flex-col items-start gap-6">
      <h1 className="text-4xl sm:text-5xl">{t("We can't find that page.")}</h1>
      <p className="max-w-lg text-lg text-muted">
        {t("The link may be old or mistyped. Let's get you back on track.")}
      </p>
      <ButtonLink href="/home">{t("Go to the start page")}</ButtonLink>
    </div>
  );
}
