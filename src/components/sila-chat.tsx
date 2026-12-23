"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { askSila } from "@/lib/sila/actions";
import { EXAMPLES, type Answer } from "@/lib/sila/questions";
import { Button, ButtonLink } from "./button";
import { INPUT } from "./input-style";
import { useT } from "./language";
import { SilaCharacter } from "./sila-character";
import { useListening } from "./use-listening";
import { useSpeech } from "./use-speech";

type Turn = { id: number; question: string; wasHeard: boolean; answer?: Answer; error?: string };

const PLAIN = "inline-flex min-h-11 min-w-11 items-center justify-center font-semibold underline underline-offset-4 hover:text-accent";
const CHOICE = "min-h-11 border border-ink px-4 py-2 text-start font-semibold transition-colors hover:bg-ink hover:text-paper disabled:opacity-60";

/** The page is still loading when its address changes, so a part like #invite is looked for until it is there. */
function showPart(href: string) {
  const id = href.split("#")[1];
  const until = Date.now() + 5_000;
  const look = () => {
    const part = document.getElementById(id);
    if (part) part.scrollIntoView();
    else if (Date.now() < until) setTimeout(look, 100);
  };
  if (id) look();
}

/**
 * The round button on every client page, and the chat it opens. The chat is only
 * kept in this browser tab until the page is reloaded. All text is shown as text.
 */
export function SilaChat() {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const newest = useRef<HTMLLIElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [isThinking, startThinking] = useTransition();
  // Quiet at first. Using the microphone turns her sound on, unless it was turned off before.
  const [sound, setSound] = useState<"quiet" | "on" | "off">("quiet");
  const { hasVoice, isSpeaking, speak, stop, prepare } = useSpeech(t.lang);
  const usedMicrophone = turns.some(({ wasHeard }) => wasHeard);
  const last = turns.at(-1);
  const greeting = t("Hi, I'm Sila. Ask me about your wallet, your stories or where to be featured.");

  // A closed panel or a mute while she was still looking something up counts too.
  const mayTalk = useRef(false);
  useEffect(() => {
    mayTalk.current = isOpen && sound === "on";
  }, [isOpen, sound]);

  const ask = (typed: string, wasHeard = false) => {
    const question = typed.trim().slice(0, 300);
    if (!question || isThinking) return;
    stop();
    const id = turns.length;
    setTurns((old) => [...old, { id, question, wasHeard }]);
    if (input.current) input.current.value = "";
    const context = turns.findLast(({ answer }) => answer)?.answer?.context ?? null;
    startThinking(async () => {
      const reply = await askSila(question, context).catch(() => ({ error: t("That didn't work. Check your internet connection and try again."), answer: undefined }));
      // Not redirected to log in, so there is always a reply. Shown before she speaks.
      if (!reply) return;
      setTurns((old) => old.map((turn) => (turn.id === id ? { ...turn, ...reply } : turn)));
      if (mayTalk.current) speak(reply.answer ? [...reply.answer.lines, ...reply.answer.steps] : [reply.error!]);
    });
  };
  const listening = useListening(t.lang, (text) => ask(text, true));

  const open = () => {
    dialog.current?.showModal();
    setOpen(true);
    // Not the text box, or a phone would cover half the panel with its keyboard.
    heading.current?.focus();
  };
  const close = () => dialog.current?.close();
  const onClosed = () => {
    setOpen(false);
    stop();
    listening.cancel();
  };

  const pressMicrophone = () => {
    if (listening.isListening) return listening.finish();
    stop();
    prepare();
    if (sound === "quiet") setSound("on");
    listening.start();
  };
  const pressSound = () => {
    if (sound === "on") {
      stop();
      return setSound("off");
    }
    setSound("on");
    speak(last?.answer ? [...last.answer.lines, ...last.answer.steps] : [greeting]);
  };

  useEffect(() => {
    newest.current?.scrollIntoView({ block: "start" });
  }, [last?.id, isThinking]);

  // A phone's keyboard makes the visible part smaller, and the text box must stay in it.
  useEffect(() => {
    const view = window.visualViewport;
    if (!isOpen || !view) return;
    const fit = () => {
      dialog.current?.style.setProperty("--view-height", `${view.height}px`);
      dialog.current?.style.setProperty("--view-top", `${view.offsetTop}px`);
    };
    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
    };
  }, [isOpen]);

  const choices = (questions: string[]) => (
    <ul className="flex flex-col items-start gap-2">
      {questions.map((question) => (
        <li key={question}>
          <button type="button" disabled={isThinking || listening.isListening} onClick={() => ask(question)} className={CHOICE}>
            {question}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <div className="sila-bar sticky bottom-0 z-10 flex justify-end border-t border-line bg-paper px-5 py-2 sm:px-8 xl:fixed xl:end-5 xl:bottom-6 xl:border-0 xl:bg-transparent xl:p-0 print:hidden">
        <button type="button" onClick={open} aria-haspopup="dialog" className="group flex items-center gap-3 font-semibold">
          <span className="underline-offset-4 group-hover:underline xl:sr-only">{t("Ask Sila")}</span>
          <span className="rounded-full border border-ink bg-white p-0.5 group-hover:border-accent">
            <SilaCharacter className="size-12" />
          </span>
        </button>
      </div>

      <dialog
        ref={dialog}
        aria-labelledby="sila-title"
        onClose={onClosed}
        // A press next to the panel lands on the dialog itself.
        onClick={(event) => event.target === event.currentTarget && close()}
        className="fixed inset-x-0 top-(--view-top,0px) bottom-auto m-0 h-(--view-height,100dvh) max-h-none w-full max-w-none bg-paper text-ink backdrop:bg-ink/40 sm:inset-auto sm:end-5 sm:bottom-5 sm:h-[min(44rem,calc(100dvh-2.5rem))] sm:w-104 sm:border sm:border-ink print:hidden"
      >
        <div className="flex h-full flex-col">
          <header className="flex items-center gap-3 border-b border-line px-5 py-3">
            <SilaCharacter className="size-14" isSpeaking={isSpeaking} />
            <h2 id="sila-title" ref={heading} tabIndex={-1} className="min-w-0 flex-1 text-lg">
              {t("Sila, your guide")}
            </h2>
            <button type="button" onClick={close} className={PLAIN}>
              {t("Close")}
            </button>
          </header>

          <div role="log" aria-label={t("Your chat with Sila")} tabIndex={0} className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-5 outline-offset-[-3px]">
            <p>{greeting}</p>
            {!turns.length && choices(EXAMPLES.map((question) => t(question)))}
            {turns.length > 0 && (
              <ol className="flex flex-col gap-8">
                {turns.map((turn) => (
                  <li key={turn.id} ref={turn === last ? newest : undefined} className="flex scroll-mt-5 flex-col gap-4">
                    <p className="max-w-[85%] self-end border border-line bg-white px-4 py-3 wrap-anywhere">
                      <span className="block text-sm text-muted">{turn.wasHeard ? t("I heard") : t("You asked")}</span>
                      <bdi>{turn.question}</bdi>
                    </p>
                    {turn.error && <p className="font-semibold text-danger">{turn.error}</p>}
                    {turn.answer && (
                      <>
                        <div className="flex flex-col gap-2 wrap-anywhere">
                          {turn.answer.lines.map((line, index) => (
                            <p key={index}>{line}</p>
                          ))}
                        </div>
                        {turn.answer.steps.length > 0 && (
                          <ol className="list-decimal ps-5 wrap-anywhere">
                            {turn.answer.steps.map((step) => (
                              <li key={step} className="py-1">
                                {step}
                              </li>
                            ))}
                          </ol>
                        )}
                        {turn.answer.links.length > 0 && (
                          <div className="flex flex-col gap-2">
                            {turn.answer.links.map(({ label, href }, index) => (
                              <ButtonLink
                                key={href}
                                href={href}
                                onClick={() => {
                                  close();
                                  showPart(href);
                                }}
                                variant={index ? "outline" : "primary"}
                                className="wrap-anywhere"
                              >
                                {label}
                              </ButtonLink>
                            ))}
                          </div>
                        )}
                        {turn === last && turn.answer.choices.length > 0 && choices(turn.answer.choices)}
                      </>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {isThinking && <p className="text-muted">{t("One moment...")}</p>}
          </div>

          <div className="border-t border-line px-5 pt-2 pb-4">
            {hasVoice && (
              <div className="flex flex-wrap gap-x-6">
                <button type="button" onClick={pressSound} className={PLAIN}>
                  {sound === "on" ? t("Turn sound off") : t("Turn sound on")}
                </button>
                {isSpeaking && (
                  <button type="button" onClick={stop} className={PLAIN}>
                    {t("Stop talking")}
                  </button>
                )}
              </div>
            )}
            {!hasVoice && usedMicrophone && (
              <p className="py-2 text-sm text-muted">{t("Your browser has no voice for this language, so I answer in text.")}</p>
            )}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                ask(input.current?.value ?? "");
              }}
              className="mt-1 flex gap-2"
            >
              <input
                ref={input}
                aria-label={t("Your question")}
                placeholder={t("Your question")}
                maxLength={300}
                autoComplete="off"
                enterKeyHint="send"
                dir="auto"
                disabled={listening.isListening}
                className={`${INPUT} min-w-0 flex-1`}
              />
              {listening.isSupported && (
                <button
                  type="button"
                  onClick={pressMicrophone}
                  disabled={isThinking}
                  aria-label={listening.isListening ? t("Stop listening") : t("Ask with the microphone")}
                  className={`flex size-12 shrink-0 items-center justify-center border transition-colors disabled:opacity-60 ${
                    listening.isListening ? "border-accent bg-accent text-white" : "border-ink hover:bg-ink hover:text-paper"
                  }`}
                >
                  <MicrophoneIcon isOn={listening.isListening} />
                </button>
              )}
              <Button type="submit" disabled={isThinking || listening.isListening} className="shrink-0 px-4">
                {t("Ask")}
              </Button>
            </form>
            <p role="status" className="mt-2 wrap-anywhere empty:hidden">
              {listening.isListening &&
                (listening.heard ? <bdi>{listening.heard}</bdi> : t("I'm listening. Press the button again when you're done."))}
            </p>
            {listening.problem && (
              <p role="alert" className="mt-2 font-semibold text-danger">
                {t(listening.problem)}
              </p>
            )}
            {listening.isSupported && (
              <p className="mt-2 text-sm text-muted">
                {t("If you use the microphone, your browser may process the audio. We don't keep it.")}
              </p>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}

function MicrophoneIcon({ isOn }: { isOn: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.750" className="size-6">
      {isOn ? (
        <path d="M7 7h10v10H7z" fill="currentColor" />
      ) : (
        <path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M8.500 21h7" />
      )}
    </svg>
  );
}
