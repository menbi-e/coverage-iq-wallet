import { getT } from "@/lib/i18n/server";
import { linkHost } from "@/lib/form";
import type { Story } from "@/lib/stories";

/** The reach and screenshot of a live story, if the agency added them. */
export async function StoryResults({ story }: { story: Story }) {
  const t = await getT();
  const { reach_estimate: reach, reach_source: source, screenshot_path: screenshot } = story;
  if (story.status !== "live" || (!reach && !screenshot)) return null;
  const address = `/stories/${story.id}/screenshot`;

  return (
    <section>
      <h2 className="text-2xl">{t("Results")}</h2>
      {reach && (
        <div className="mt-6">
          <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="font-heading text-5xl font-semibold tracking-tight">
              {t.number(reach)}
            </span>
            <span className="border border-ink px-2 py-1 text-sm font-semibold">{t("Estimated")}</span>
          </p>
          <p className="mt-2">{t("people reached")}</p>
          <p className="text-sm wrap-anywhere text-muted">{t.rich("Source: {source}", { source: <bdi>{linkHost(source ?? "") || source}</bdi> })}</p>
        </div>
      )}
      {screenshot && (
        <a
          href={address}
          target="_blank"
          rel="noopener"
          className="mt-6 block max-w-xl border border-line bg-white p-4 font-semibold underline underline-offset-4 hover:text-accent"
        >
          {/* Private, so it can't go through the public image service. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={address} alt={t("Screenshot of the live story")} loading="lazy" className="max-h-96 w-full object-contain object-top" />
          <span className="mt-3 flex min-h-11 items-center">{t("Open the screenshot")}</span>
          <span className="sr-only">{t("Opens in a new tab")}</span>
        </a>
      )}
    </section>
  );
}
