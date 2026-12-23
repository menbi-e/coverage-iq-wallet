import type { Metadata } from "next";
import { LogOutButton } from "@/components/log-out-button";
import { MessagePage } from "@/components/message-page";

export const metadata: Metadata = { title: "Account not ready" };

/** Shown when a login exists but has no profile in the database. */
export default function AccountNotReadyPage() {
  return (
    <MessagePage
      title="Your account isn't ready."
      text="We couldn't find your company details. Please contact your agency, or log out and use another account."
    >
      <LogOutButton variant="outline" />
    </MessagePage>
  );
}
