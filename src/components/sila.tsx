import { cookies } from "next/headers";
import { getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/auth";
import { guideTip, welcomeSteps, type GuidePage } from "@/lib/guide";
import { loadGuide } from "@/lib/guide-data";
import { SilaBox } from "./sila-box";
import { TextLink } from "./text-link";

/** The guide on a client page. If anything goes wrong it isn't there, and the page works. */
export async function Sila({ page }: { page: GuidePage }) {
  const t = await getT();
  const { supabase, profile } = await requireUser();
  if (profile.role !== "client") return null;
  const data = await loadGuide(supabase, profile);
  if (!data) return null;
  const startClosed = (await cookies()).get("sila_closed")?.value === "1";

  const steps = page === "home" ? welcomeSteps(data) : null;
  if (steps) {
    const next = steps.find(({ isDone }) => !isDone)!;
    const text = `${t.n("welcome_steps", steps.length)} ${t(next.next)}`;
    return (
      <SilaBox text={text} startClosed={startClosed}>
        <p className="mt-1">{text}</p>
        <ol className="mt-3 border-t border-line">
          {steps.map(({ label, href, isDone }, index) => (
            <li key={label} className="flex items-center justify-between gap-4 border-b border-line py-1">
              {isDone ? (
                <span className="flex min-h-11 items-center text-muted">
                  {index + 1}. {t(label)}
                </span>
              ) : (
                <TextLink href={href}>
                  {index + 1}. {t(label)}
                </TextLink>
              )}
              <span className={`shrink-0 text-sm font-semibold ${isDone ? "text-ok" : "text-muted"}`}>
                {isDone ? t("Done") : t("To do")}
              </span>
            </li>
          ))}
        </ol>
      </SilaBox>
    );
  }

  const text = guideTip(page, data, t);
  return (
    <SilaBox text={text} startClosed={startClosed}>
      <p className="mt-1 break-words">{text}</p>
      {page !== "planner" && <TextLink href="/planner">{t("Plan a campaign")}</TextLink>}
    </SilaBox>
  );
}
