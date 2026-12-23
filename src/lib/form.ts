export type FormState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string>;
  /** What the person typed, so the form is not cleared. Never passwords. */
  values?: Record<string, string>;
  /** The second step of a ReviewForm: what will happen, before it happens. */
  review?: {
    title: string;
    lines: [label: string, value: string][];
    warnings?: string[];
    confirm: string;
    /** What the numbers were based on. Sent back, so a change in between stops it. */
    expected?: string;
  };
};

export function readText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export function readPassword(formData: FormData): string {
  const value = formData.get("password");
  return typeof value === "string" ? value : "";
}

export function checkName(value: string, label: string): string | undefined {
  if (!value) return `Please enter your ${label}.`;
  if (value.length > 120) return `Please use 120 characters or fewer.`;
}

export function checkEmail(value: string): string | undefined {
  if (!value) return "Please enter your email.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
    return "Please enter a full email address, like name@company.com.";
}

export function checkNewPassword(value: string): string | undefined {
  if (value.length < 8) return "Please use at least 8 characters.";
  if (new TextEncoder().encode(value).length > 72)
    return "Please use a shorter password (72 characters or fewer).";
}

/** A full web link. The database checks the same thing. */
export function checkLink(value: string, { httpsOnly = false } = {}): string | undefined {
  const start = httpsOnly ? /^https:\/\/[^\s/]+\.[^\s]+$/i : /^https?:\/\/[^\s]+$/i;
  if (!start.test(value) || !URL.canParse(value))
    return "Please paste the full link, starting with https://";
  // "https://known-site.com@bad-site.com" opens bad-site.com.
  if (new URL(value).username || new URL(value).password)
    return "This link hides where it really goes. Please paste the normal link.";
  if (value.length > 500) return "This link is too long. Please use a shorter one.";
}

/** Where a link really goes, like "drive.google.com". */
export const linkHost = (href: string) =>
  URL.canParse(href) ? new URL(href).hostname.replace(/^www\./, "") : "";

/** Drops fields without a problem. Null when everything is fine. */
export function collectErrors(
  checks: Record<string, string | undefined>,
): Record<string, string> | null {
  const errors = Object.entries(checks).filter(
    (entry): entry is [string, string] => Boolean(entry[1]),
  );
  return errors.length ? Object.fromEntries(errors) : null;
}
