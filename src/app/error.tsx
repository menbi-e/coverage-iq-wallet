"use client";

import { useEffect } from "react";
import { Button } from "@/components/button";
import { MessagePage } from "@/components/message-page";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <MessagePage
      title="Something went wrong."
      text="This is a problem on our side. Please try again in a moment."
    >
      <Button onClick={() => retry()}>Try again</Button>
    </MessagePage>
  );
}
