import type { Metadata } from "next";
import { AuthHeading } from "@/components/auth-heading";
import { ButtonLink } from "@/components/button";
import { TextLink } from "@/components/text-link";

export const metadata: Metadata = { title: "Check your email" };

export default function CheckEmailPage() {
  return (
    <>
      <AuthHeading
        title="Check your email"
        text="We sent you a link to confirm your email address. Open it to finish signing up. If you don't see it, look in your spam folder."
      />
      <ButtonLink href="/login" className="w-full">
        Go to log in
      </ButtonLink>
      <p className="mt-8 text-muted">
        No email? You may already have an account with this address.{" "}
        <TextLink href="/forgot-password">Reset your password</TextLink>
      </p>
    </>
  );
}
