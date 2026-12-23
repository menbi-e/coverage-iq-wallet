import type { Metadata } from "next";
import { ButtonLink } from "@/components/button";
import { MessagePage } from "@/components/message-page";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <MessagePage
      title="We can't find that page."
      text="The link may be old or mistyped. Let's get you back on track."
    >
      <ButtonLink href="/">Go to the start page</ButtonLink>
    </MessagePage>
  );
}
