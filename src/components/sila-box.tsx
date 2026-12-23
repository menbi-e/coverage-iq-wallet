"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useT } from "@/components/language";
import { SilaCharacter } from "./sila-character";
import { useSpeech } from "./use-speech";

const BUTTON = "inline-flex min-h-11 items-center font-semibold underline underline-offset-4 hover:text-accent";

/** Closing lasts until the browser is closed. Turning off is on the Account page. */
export function SilaBox({
  text,
  startClosed,
  children,
}: {
  text: string;
  startClosed: boolean;
  children: ReactNode;
}) {
  const t = useT();
  const [isClosed, setClosed] = useState(startClosed);
  const { hasVoice, isSpeaking, speak, stop } = useSpeech(t.lang);
  // Another text: stop reading the old one.
  useEffect(() => stop, [stop, text]);

  const close = (value: boolean) => {
    stop();
    setClosed(value);
    document.cookie = `sila_closed=${value ? "1; path=/" : "; path=/; max-age=0"}; samesite=lax`;
  };
  if (isClosed)
    return (
      <div className="print:hidden">
        <button type="button" onClick={() => close(false)} className={`${BUTTON} gap-3`}>
          <SilaCharacter className="size-8" />
          {t("Show Sila, your guide")}
        </button>
      </div>
    );

  return (
    <aside aria-label={t("Sila, your guide")} className="flex items-start gap-4 border border-line bg-white p-4 sm:gap-6 sm:p-6 print:hidden">
      <SilaCharacter className="size-12 sm:size-16" isSpeaking={isSpeaking} />
      <div className="min-w-0 flex-1">
        <p className="font-heading font-semibold">{t("Sila, your guide")}</p>
        {children}
        <div className="mt-2 flex flex-wrap gap-x-6">
          {hasVoice && (
            <button type="button" onClick={() => (isSpeaking ? stop() : speak([text]))} className={BUTTON}>
              {isSpeaking ? t("Stop") : t("Listen")}
            </button>
          )}
          <button type="button" onClick={() => close(true)} className={BUTTON}>
            {t("Close")}
          </button>
        </div>
      </div>
    </aside>
  );
}
