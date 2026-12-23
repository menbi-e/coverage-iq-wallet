export type FormState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string>;
  /** What the person typed, so the form is not cleared. Never passwords. */
  values?: Record<string, string>;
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
  if (value.length > 500) return "This link is too long. Please use a shorter one.";
}

/** Drops fields without a problem. Null when everything is fine. */
export function collectErrors(
  checks: Record<string, string | undefined>,
): Record<string, string> | null {
  const errors = Object.entries(checks).filter(
    (entry): entry is [string, string] => Boolean(entry[1]),
  );
  return errors.length ? Object.fromEntries(errors) : null;
}
