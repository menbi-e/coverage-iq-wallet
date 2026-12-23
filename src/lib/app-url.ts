import "server-only";

/** The real address of the site, without a slash at the end. Vercel sets it. */
export function appUrl() {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return host ? `https://${host}` : "http://localhost:3000";
}
