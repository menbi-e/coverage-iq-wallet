import "server-only";
import { appUrl } from "../app-url";
import { EN } from "../i18n";
import { ARABIC } from "../i18n/arabic";
import { createServiceClient } from "../supabase/service";
import { renderEmail, type QueuedEmail } from "./content";
import { openMailer, type MailServer } from "./smtp";

const GMAIL: MailServer = { host: "smtp.gmail.com", port: 465, secure: true };
const MAX_MS = 40_000;

/** Null when the variables aren't set. Then emails wait, and all else works. */
export function mailSettings() {
  const user = process.env.SMTP_USER?.trim();
  // Google shows app passwords with spaces in between.
  const password = process.env.SMTP_APP_PASSWORD?.replace(/\s/g, "");
  if (!user || !password) return null;
  return { user, password, name: process.env.EMAIL_FROM_NAME?.trim() || "Coverage IQ Wallet" };
}

/**
 * Makes new nudges and sends waiting emails. It runs after a page or action has
 * already answered, and never throws, so it can't get in the way of anything.
 */
export async function runBackgroundWork(server = GMAIL): Promise<void> {
  try {
    const db = createServiceClient();
    if (!db) return;
    const { error } = await db.rpc("run_nudges");
    if (error) console.error("Could not make nudges", error.message);
    await sendDueEmails(db, server);
  } catch (error) {
    console.error("Background work failed", error instanceof Error ? error.message : "");
  }
}

async function sendDueEmails(
  db: NonNullable<ReturnType<typeof createServiceClient>>,
  server: MailServer,
) {
  const settings = mailSettings();
  if (!settings) return;
  const { data: isDue, error } = await db.rpc("emails_due");
  if (error) throw new Error(error.message);
  if (!isDue) return;

  // Log in before taking an email from the queue, so a wrong password or an
  // outage leaves every email untouched.
  let mailer: Awaited<ReturnType<typeof openMailer>>;
  try {
    mailer = await openMailer(server, settings.user, settings.password);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "No connection";
    console.error("Could not reach the mail server", message);
    await db.rpc("set_email_connection", { p_error: message });
    return;
  }

  try {
    await db.rpc("set_email_connection", { p_error: null });
    const stopAt = Date.now() + MAX_MS;
    while (Date.now() < stopAt) {
      const { data, error: claimError } = await db.rpc("claim_email");
      if (claimError) throw new Error(claimError.message);
      if (!data) return;
      const email = data as unknown as QueuedEmail;
      const { data: lang, error: langError } = await db.rpc("email_language", { p_email_id: email.id });
      // English is better than no email.
      if (langError) console.error("Could not read the language", langError.message);
      const result = await mailer.send({
        id: `email-${email.id}`,
        from: { name: settings.name, address: settings.user },
        to: { name: email.to_name, address: email.to_email },
        ...renderEmail(email, appUrl(), lang === "ar" ? ARABIC : EN),
      });
      if (result.error) console.error("Email problem", email.id, result.outcome, result.error);
      const { error: saveError } = await db.rpc("finish_email", {
        p_email_id: email.id,
        p_outcome: result.outcome,
        p_error: result.error ?? null,
      });
      if (saveError) throw new Error(saveError.message);
      if (result.outcome === "unknown") return;
      if (result.outcome === "refused") await mailer.reset();
    }
  } finally {
    mailer.close();
  }
}
