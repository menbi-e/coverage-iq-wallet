"use client";

import { useSyncExternalStore } from "react";
import { formatDateTime } from "@/lib/dates";
import { formatPercent } from "@/lib/money";
import { ButtonLink } from "./button";

const everySecond = (tick: () => void) => {
  const timer = setInterval(tick, 1000);
  return () => clearInterval(timer);
};
const secondsNow = () => Math.floor(Date.now() / 1000);

/** "2 days 04:05:09" */
export function timeLeft(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const clock = [Math.floor((seconds % 86_400) / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  return days ? `${days} ${days === 1 ? "day" : "days"} ${clock}` : clock;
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
        <h2 className="text-2xl break-words">{title}</h2>
        <p className="mt-2">
          {formatPercent(percentBps)} off a story with code <strong className="break-all">{code}</strong>
        </p>
        <p className="mt-4 text-sm text-muted">Ends {formatDateTime(endsAt)}</p>
        <p role="timer" className="min-h-9 font-heading text-3xl font-semibold tabular-nums">
          {left !== null && timeLeft(left)}
        </p>
      </div>
      <ButtonLink href={`/stories/new?code=${encodeURIComponent(code)}`}>Use this code</ButtonLink>
    </section>
  );
}
