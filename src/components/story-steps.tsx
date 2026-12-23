import { formatDate } from "@/lib/dates";
import { STATUS_LABELS, STEPS, statusLabel, type Story } from "@/lib/stories";

/** Requested, Pitching, Secured, Live, with the date each step was reached. */
export function StorySteps({ story }: { story: Story }) {
  const dates = {
    requested: story.requested_at,
    pitching: story.pitching_at,
    secured: story.secured_at,
    live: story.live_at,
  };

  return (
    <div>
      <ol className="grid gap-4 sm:grid-cols-4">
        {STEPS.map((step) => {
          const date = dates[step];
          const isCurrent = story.status === step;
          return (
            <li
              key={step}
              aria-current={isCurrent ? "step" : undefined}
              className={`border-t-2 pt-3 ${
                isCurrent ? "border-accent" : date ? "border-ink" : "border-line text-muted"
              }`}
            >
              <span className="block font-heading text-lg font-semibold">{STATUS_LABELS[step]}</span>
              <span className="block text-sm text-muted">{date ? formatDate(date) : "Not yet"}</span>
            </li>
          );
        })}
      </ol>
      {story.cancelled_at && (
        <p className="mt-6 font-semibold">
          {statusLabel(story)} on {formatDate(story.cancelled_at)}
        </p>
      )}
      {story.end_reason && <p className="mt-1 break-words text-muted">Reason: {story.end_reason}</p>}
    </div>
  );
}
