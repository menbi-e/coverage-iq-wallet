"use client";

import { useEffect } from "react";
import { Button } from "@/components/button";
import { MessagePage } from "@/components/message-page";
import { useT } from "@/components/language";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <MessagePage
      title={t("Something went wrong.")}
      text={t("This is a problem on our side. Please try again in a moment.")}
    >
      <Button onClick={() => retry()}>{t("Try again")}</Button>
    </MessagePage>
  );
}
