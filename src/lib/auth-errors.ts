import type { AuthError } from "@supabase/supabase-js";
import type { Phrase } from "./i18n";

export const NOT_CONNECTED: Phrase =
  "Accounts are not connected yet. Please try again later.";

const MESSAGES: Record<string, Phrase> = {
  invalid_credentials: "That email and password don't match. Please try again.",
  email_not_confirmed:
    "Please confirm your email first. Open the link we sent you, then log in.",
  email_exists: "An account with this email already exists. Log in instead.",
  user_already_exists: "An account with this email already exists. Log in instead.",
  weak_password: "That password is too easy to guess. Please choose a stronger one.",
  same_password: "Please choose a password that is different from your old one.",
  email_address_invalid: "Please check the email address and try again.",
  email_address_not_authorized:
    "We can't send email to this address yet. Please contact your agency.",
  over_email_send_rate_limit:
    "Too many emails were sent. Please wait a while and try again.",
  over_request_rate_limit: "Too many tries. Please wait a few minutes and try again.",
  signup_disabled: "Sign up is closed at the moment. Please contact your agency.",
  user_banned: "This account is blocked. Please contact your agency.",
  reauthentication_needed:
    "For your safety, please ask for a new reset link and try again.",
};

export function authErrorMessage(error: AuthError): Phrase {
  const message = error.code && MESSAGES[error.code];
  if (message) return message;
  console.error("Auth error", error.code, error.status, error.message);
  return "Something went wrong on our side. Please try again in a moment.";
}
