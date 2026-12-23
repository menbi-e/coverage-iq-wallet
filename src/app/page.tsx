import { ButtonLink } from "@/components/button";
import { SiteHeader } from "@/components/site-header";
import type { Phrase } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

const STEPS: { title: Phrase; text: Phrase }[] = [
  {
    title: "Load your credit",
    text: "Add credit in AED to your company's wallet.",
  },
  {
    title: "Request a story",
    text: "Tell us where you want your story. The cost goes on hold in your wallet. It isn't charged yet.",
  },
  {
    title: "Pay when it's live",
    text: "We charge your credit only when your story is published. If it isn't, the full amount is yours again.",
  },
];

export default async function LandingPage() {
  const t = await getT();
  return (
    <>
      <SiteHeader />
      <main id="content" tabIndex={-1} className="flex-1">
        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-32">
          <h1 className="max-w-4xl text-[2.6rem] leading-[1.05] sm:text-7xl">
            {t("Your credit stays yours until your story is live.")}
          </h1>
          <p className="mt-8 max-w-xl text-lg text-muted">
            {t("Coverage IQ Wallet is the simple way to request stories in the media and pay only for the ones that are published.")}
          </p>
          <div className="mt-10 flex flex-col gap-4 sm:flex-row">
            <ButtonLink href="/signup">{t("Sign up")}</ButtonLink>
            <ButtonLink href="/login" variant="outline">
              {t("Log in")}
            </ButtonLink>
          </div>
        </section>
        <section className="bg-black-area text-paper">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
            <h2 className="text-3xl sm:text-4xl">{t("How it works")}</h2>
            <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
              {STEPS.map((step, index) => (
                <li key={step.title} className="border-t border-paper/30 pt-6">
                  <span aria-hidden className="font-heading text-5xl font-semibold">
                    {index + 1}
                  </span>
                  <h3 className="mt-6 text-xl">{t(step.title)}</h3>
                  <p className="mt-3 text-paper/75">{t(step.text)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
      <footer className="mx-auto w-full max-w-6xl px-5 py-8 text-sm text-muted sm:px-8">
        Coverage IQ Wallet
      </footer>
    </>
  );
}
