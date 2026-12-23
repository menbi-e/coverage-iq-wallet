import type { Metadata } from "next";
import { AuthHeading } from "@/components/auth-heading";
import { ActionForm, Notice } from "@/components/form";
import { TextLink } from "@/components/text-link";
import { sendResetLink } from "../actions";

export const metadata: Metadata = { title: "Forgot password" };

export default async function ForgotPasswordPage({ searchParams }: PageProps<"/forgot-password">) {
  const { problem } = await searchParams;

  return (
    <>
      <AuthHeading
        title="Forgot your password?"
        text="Enter your email and we'll send you a link to set a new one."
      />
      {problem === "link" && (
        <div className="mb-6">
          <Notice tone="error">
            That reset link is old or already used. Ask for a new one below, then
            open it on this same device.
          </Notice>
        </div>
      )}
      <ActionForm
        action={sendResetLink}
        submitLabel="Send reset link"
        pendingLabel="Sending..."
        fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]}
      />
      <div className="mt-6">
        <TextLink href="/login">Back to log in</TextLink>
      </div>
    </>
  );
}
