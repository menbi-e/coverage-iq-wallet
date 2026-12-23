"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Lang, Phrase } from "@/lib/i18n";

/** The part of the browser's speech recognition we use. TypeScript doesn't have it. */
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const findRecognition = () => {
  const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as RecognitionWindow;
  return SpeechRecognition ?? webkitSpeechRecognition;
};
const never = () => () => {};

const PROBLEMS: Record<string, Phrase | null> = {
  aborted: null,
  "no-speech": "I didn't hear anything. Press the microphone to try again.",
  "not-allowed": "The microphone is blocked. Allow it in your browser's settings, or type your question.",
  "service-not-allowed": "The microphone is blocked. Allow it in your browser's settings, or type your question.",
};

/** Listens only after start(), for one question. Nothing is recorded or sent by us. */
export function useListening(language: Lang, onHeard: (text: string) => void) {
  const isSupported = useSyncExternalStore(never, () => Boolean(findRecognition()), () => false);
  const [isListening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [problem, setProblem] = useState<Phrase | null>(null);
  const current = useRef<Recognition | null>(null);

  const cancel = useCallback(() => {
    const recognition = current.current;
    current.current = null;
    recognition?.abort();
    setListening(false);
    setHeard("");
    setProblem(null);
  }, []);

  const start = () => {
    const Recognition = findRecognition();
    if (!Recognition || current.current) return;
    const recognition = new Recognition();
    let text = "";
    let failed: Phrase | null = null;
    recognition.lang = language === "ar" ? "ar-AE" : "en-US";
    recognition.interimResults = true;
    recognition.onresult = ({ results }) => {
      if (current.current !== recognition) return;
      text = Array.from(results, (result) => result[0].transcript).join(" ").replace(/\s+/g, " ").trim().slice(0, 300);
      setHeard(text);
    };
    recognition.onerror = ({ error }) => {
      failed = error in PROBLEMS ? PROBLEMS[error] : "The microphone didn't work here. Please type your question.";
    };
    recognition.onend = () => {
      if (current.current !== recognition) return;
      current.current = null;
      setListening(false);
      setHeard("");
      if (failed) setProblem(failed);
      else if (text) onHeard(text);
      else setProblem(PROBLEMS["no-speech"]);
    };
    current.current = recognition;
    setProblem(null);
    setHeard("");
    setListening(true);
    try {
      recognition.start();
    } catch {
      current.current = null;
      setListening(false);
      setProblem("The microphone didn't work here. Please type your question.");
    }
  };
  /** Done talking: the browser finishes what it heard, and onend asks it. */
  const finish = () => current.current?.stop();

  useEffect(() => () => {
    current.current?.abort();
    current.current = null;
  }, []);
  return { isSupported, isListening, heard, problem, start, finish, cancel };
}
