const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Dubai" });
const dateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Dubai",
});

/** Dates are always shown in Dubai time. */
export const formatDate = (iso: string) => date.format(new Date(iso));
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));

/** The start of a "2026-12-23" day in Dubai, moved by some days. Null if invalid. */
export function dubaiDayStart(day: string, addDays = 0): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const utc = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== day) return null;
  // Dubai is always 4 hours ahead of UTC.
  return new Date(utc.getTime() + (addDays * 24 - 4) * 3_600_000).toISOString();
}

/** For a date and time box, in Dubai time: "2026-12-23T18:00". */
export const toDubaiInput = (iso: string) =>
  new Date(Date.parse(iso) + 4 * 3_600_000).toISOString().slice(0, 16);

/** The other way around. Null if it isn't a real date and time. */
export function fromDubaiInput(text: string): string | null {
  const day = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  const start = day && dubaiDayStart(day[1]);
  if (!start) return null;
  return new Date(Date.parse(start) + (Number(day[2]) * 60 + Number(day[3])) * 60_000).toISOString();
}
