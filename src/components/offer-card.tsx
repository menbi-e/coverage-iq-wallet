"use client";

import { useSyncExternalStore } from "react";
import { useT } from "@/components/language";
import type { T } from "@/lib/i18n";
import { ButtonLink } from "./button";

const everySecond = (tick: () => void) => {
  const timer = setInterval(tick, 1000);
  return () => clearInterval(timer);
};
const secondsNow = () => Math.floor(Date.now() / 1000);

/** "2 days 04:05:09" */
export function timeLeft(seconds: number, t: T): string {
  const days = Math.floor(seconds / 86_400);
  const clock = [Math.floor((seconds % 86_400) / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  return days ? t.n("days_and_clock", days, { clock }) : clock;
}

/** An offer with a live countdown. It removes itself when the time is up. */
export function OfferCard({
  code,
  title,
  percent_bps: percentBps,
  ends_at: endsAt,
}: {
  code: string;
  title: string;
  percent_bps: number;
  ends_at: string;
}) {
  const t = useT();
  // Null on the server, which doesn't know the time of this screen.
  const now = useSyncExternalStore(everySecond, secondsNow, () => null);
  const left = now === null ? null : Math.floor(Date.parse(endsAt) / 1000) - now;
  if (left !== null && left <= 0) return null;

  return (
    <section
      aria-label={title}
      className="flex flex-col gap-6 border border-ink bg-white p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8"
    >
      <div className="min-w-0">
        <h2 className="text-2xl break-words"><bdi>{title}</bdi></h2>
        <p className="mt-2">
          {t.rich("{percent} off a story with code {code}", {
            percent: t.percent(percentBps),
            code: (
              <strong dir="ltr" className="break-all">
                {code}
              </strong>
            ),
          })}
        </p>
        <p className="mt-4 text-sm text-muted">{t("Ends {date}", { date: t.dateTime(endsAt) })}</p>
        <p role="timer" className="min-h-9 font-heading text-3xl font-semibold tabular-nums">
          {left !== null && timeLeft(left, t)}
        </p>
      </div>
      <ButtonLink href={`/stories/new?code=${encodeURIComponent(code)}`}>{t("Use this code")}</ButtonLink>
    </section>
  );
}
