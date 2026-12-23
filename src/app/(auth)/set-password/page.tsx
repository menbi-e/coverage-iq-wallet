import type { Metadata } from "next";
import { AuthHeading } from "@/components/auth-heading";
import { ActionForm } from "@/components/form";
import { requireUser } from "@/lib/auth";
import { setPassword } from "../actions";

export const metadata: Metadata = { title: "Set a new password" };

export default async function SetPasswordPage() {
  const { profile } = await requireUser();

  return (
    <>
      <AuthHeading title="Set a new password" text={`For ${profile.email}.`} />
      <ActionForm
        action={setPassword}
        submitLabel="Save new password"
        pendingLabel="Saving..."
        fields={[
          {
            name: "password",
            label: "New password",
            type: "password",
            autoComplete: "new-password",
            hint: "At least 8 characters.",
          },
        ]}
      />
    </>
  );
}
