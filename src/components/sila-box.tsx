"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { SilaCharacter } from "./sila-character";

const englishVoice = () =>
  typeof speechSynthesis === "undefined"
    ? undefined
    : speechSynthesis.getVoices().find(({ lang }) => /^en\b/i.test(lang));

/** Browsers load their voices a moment later, and some have none. */
const useVoice = () =>
  useSyncExternalStore(
    (changed) => {
      if (typeof speechSynthesis === "undefined" || !speechSynthesis.addEventListener) return () => {};
      speechSynthesis.addEventListener("voiceschanged", changed);
      return () => speechSynthesis.removeEventListener("voiceschanged", changed);
    },
    () => Boolean(englishVoice()),
    () => false,
  );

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
  const [isClosed, setClosed] = useState(startClosed);
  const [isReading, setReading] = useState(false);
  const hasVoice = useVoice();
  // Another page or another text: stop reading the old one.
  useEffect(() => () => {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }, [text]);

  const close = (value: boolean) => {
    if (hasVoice) speechSynthesis.cancel();
    setReading(false);
    setClosed(value);
    document.cookie = `sila_closed=${value ? "1; path=/" : "; path=/; max-age=0"}; samesite=lax`;
  };
  const listen = () => {
    speechSynthesis.cancel();
    if (isReading) return setReading(false);
    const speech = new SpeechSynthesisUtterance(text);
    speech.voice = englishVoice() ?? null;
    speech.lang = speech.voice?.lang ?? "en";
    speech.onend = speech.onerror = () => setReading(false);
    setReading(true);
    speechSynthesis.speak(speech);
  };

  if (isClosed)
    return (
      <div className="print:hidden">
        <button type="button" onClick={() => close(false)} className={`${BUTTON} gap-3`}>
          <SilaCharacter className="size-8" />
          Show Sila, your guide
        </button>
      </div>
    );

  return (
    <aside aria-label="Sila, your guide" className="flex items-start gap-4 border border-line bg-white p-4 sm:gap-6 sm:p-6 print:hidden">
      <SilaCharacter className="size-12 sm:size-16" />
      <div className="min-w-0 flex-1">
        <p className="font-heading font-semibold">Sila, your guide</p>
        {children}
        <div className="mt-2 flex flex-wrap gap-x-6">
          {hasVoice && (
            <button type="button" onClick={listen} className={BUTTON}>
              {isReading ? "Stop" : "Listen"}
            </button>
          )}
          <button type="button" onClick={() => close(true)} className={BUTTON}>
            Close
          </button>
        </div>
      </div>
    </aside>
  );
}
