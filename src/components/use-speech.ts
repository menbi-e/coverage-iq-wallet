"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { plainText, type Lang } from "@/lib/i18n";

const canSpeak = () => typeof speechSynthesis !== "undefined";
const findVoice = (language: Lang) =>
  canSpeak() ? speechSynthesis.getVoices().find(({ lang }) => new RegExp(`^${language}\\b`, "i").test(lang)) : undefined;

/** Browsers load their voices a moment later, and some have none. */
const useVoice = (language: Lang) =>
  useSyncExternalStore(
    (changed) => {
      if (!canSpeak() || !speechSynthesis.addEventListener) return () => {};
      speechSynthesis.addEventListener("voiceschanged", changed);
      return () => speechSynthesis.removeEventListener("voiceschanged", changed);
    },
    () => Boolean(findVoice(language)),
    () => false,
  );

/** Reads aloud with the browser's own voice in this language. Without one, `hasVoice` is false and nothing is read. */
export function useSpeech(language: Lang) {
  const hasVoice = useVoice(language);
  const [isSpeaking, setSpeaking] = useState(false);
  // The lines being read. Kept, because some browsers forget lines nobody holds on to.
  const reading = useRef<SpeechSynthesisUtterance[] | null>(null);

  const stop = useCallback(() => {
    if (!reading.current) return;
    reading.current = null;
    setSpeaking(false);
    speechSynthesis.cancel();
  }, []);

  const speak = useCallback(
    (lines: string[]) => {
      const voice = findVoice(language);
      if (!voice || !lines.length) return;
      speechSynthesis.cancel();
      const utterances = lines.map((line) => {
        const speech = new SpeechSynthesisUtterance(plainText(line));
        speech.voice = voice;
        speech.lang = voice.lang;
        return speech;
      });
      const done = () => {
        if (reading.current !== utterances) return;
        reading.current = null;
        setSpeaking(false);
      };
      for (const speech of utterances) speech.onerror = done;
      utterances.at(-1)!.onend = done;
      reading.current = utterances;
      setSpeaking(true);
      for (const speech of utterances) speechSynthesis.speak(speech);
    },
    [language],
  );

  /** iPhones only speak later on when speaking was allowed by a press. Call it from one. */
  const prepare = useCallback(() => {
    if (findVoice(language) && !reading.current) speechSynthesis.speak(new SpeechSynthesisUtterance(""));
  }, [language]);

  // Another page or another language: nobody is listening to the old text.
  useEffect(() => stop, [stop, language]);
  return { hasVoice, isSpeaking, speak, stop, prepare };
}
