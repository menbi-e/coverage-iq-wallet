import { createElement, Fragment, type ReactNode } from "react";
import { formatDate, formatDateTime } from "../dates";
import { FILS_PER_AED, formatAed, formatPercent } from "../money";
import type { Phrase } from "./ar";
import type { ArabicPlural } from "./ar-plurals";
import { EN_PLURALS, type PluralKey } from "./plurals";

export type { Phrase } from "./ar";
export const LANGUAGES = ["en", "ar"] as const;
export type Lang = (typeof LANGUAGES)[number];
export const isLang = (value: unknown): value is Lang => value === "en" || value === "ar";

type Vars = Record<string, string | number>;

/**
 * All words the visitor and client pages show. The English sentence is the key,
 * so English stays exactly as written, and a sentence without Arabic is a type
 * error. Words in { } are filled in.
 */
export type T = {
  (phrase: Phrase, vars?: Vars): string;
  lang: Lang;
  /** A whole sentence that depends on a number, which fills in {n}. */
  n: (key: PluralKey, count: number, vars?: Vars) => string;
  /** Like t(), with elements such as links inside the sentence. */
  rich: (phrase: Phrase, parts: Record<string, ReactNode>) => ReactNode;
  aed: (fils: number) => string;
  /** "+ 100 AED", "- 100 AED", or just the size when nothing changes. */
  signedAed: (change: number, size?: number) => string;
  number: (value: number) => string;
  percent: (bps: number) => string;
  date: (iso: string) => string;
  dateTime: (iso: string) => string;
  /** "2026-12" → "December 2026" */
  month: (month: string) => string;
  list: (items: string[]) => string;
  /** Words our first publications came with. What staff typed later stays as it is. */
  seed: (text: string) => string;
};

/** Keeps a name, code or email in its own direction inside an Arabic sentence. */
export const isolate = (text: string) => `\u2068${text}\u2069`;
/** Makes a % stay behind its number in Arabic. */
const LTR = "\u200e";
/** A plus or minus stays in front of its number, and the number before the word for dirham. */
const signed = (sign: string, digits: string) => `\u2066${LTR}${sign}${digits}\u2069`;

/** The same text without the invisible direction marks, for files and reading aloud. */
export const plainText = (text: string) => text.replace(/[\u200e\u200f\u2066-\u2069]/g, "");

/** Arabic keyboards can type ٠١٢, and amounts are read and shown with 0-9. */
export const westernDigits = (text: string) =>
  text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replaceAll("٫", ".")
    .replaceAll("٬", ",");

const fill = (text: string, vars: Vars | undefined, show: (value: string | number) => string) =>
  text.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (vars?.[name] === undefined) throw new Error(`Nothing given for {${name}} in "${text}"`);
    return show(vars[name]);
  });

const wholeNumber = new Intl.NumberFormat("en-US");
const months = (locale: string) =>
  new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
/** Western digits and the Gregorian calendar, in Dubai time. */
const AR_LOCALE = "ar-u-ca-gregory-nu-latn";
const arDate = new Intl.DateTimeFormat(AR_LOCALE, {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Dubai",
});
const arTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });
const arPlural = new Intl.PluralRules("ar");
const monthFormat = { en: months("en-GB"), ar: months(AR_LOCALE) };

export type Arabic = {
  phrases: Record<Phrase, string>;
  plurals: Record<PluralKey, ArabicPlural>;
  seed: Record<string, string>;
};

/** English needs no dictionary. The Arabic one is in ./arabic, so English pages never load it. */
export function makeTranslator(arabic?: Arabic): T {
  const isAr = arabic !== undefined;
  const lang: Lang = isAr ? "ar" : "en";
  const show = (value: string | number) =>
    typeof value === "number" ? String(value) : isAr ? isolate(value) : value;
  const words = (phrase: Phrase) => (arabic ? arabic.phrases[phrase] : phrase);
  const aed = (fils: number, plus = false) => {
    if (!isAr) return formatAed(fils);
    const size = Math.abs(fils);
    const rest = size % FILS_PER_AED;
    const decimals = rest ? `.${String(rest).padStart(2, "0")}` : "";
    const digits = `${wholeNumber.format(Math.floor(size / FILS_PER_AED))}${decimals}`;
    const sign = plus ? "+" : fils < 0 ? "-" : "";
    return `${sign ? signed(sign, digits) : digits} درهم`;
  };

  const t = (phrase: Phrase, vars?: Vars) => fill(words(phrase), vars, show);
  return Object.assign(t, {
    lang,
    n: (key: PluralKey, count: number, vars?: Vars) => {
      const all = { n: wholeNumber.format(count), ...vars };
      if (!arabic) return fill(EN_PLURALS[key][count === 1 ? "one" : "other"], all, show);
      const form = arPlural.select(count);
      // Numbers don't need a direction of their own.
      return fill(arabic.plurals[key][form === "zero" ? "other" : form].replace("{n}", all.n), vars, show);
    },
    rich: (phrase: Phrase, parts: Record<string, ReactNode>) =>
      words(phrase)
        .split(/(\{\w+\})/)
        .map((piece, index) => {
          const name = /^\{(\w+)\}$/.exec(piece)?.[1];
          return createElement(Fragment, { key: index }, name ? parts[name] : piece);
        }),
    aed: (fils: number) => aed(fils),
    signedAed: (change: number, size = Math.abs(change)) => {
      const sign = change > 0 ? "+" : change < 0 ? "-" : "";
      if (!sign) return aed(size);
      return isAr ? aed(change < 0 ? -size : size, change > 0) : `${sign} ${aed(size)}`;
    },
    number: (value: number) => wholeNumber.format(value),
    percent: (bps: number) => (isAr ? LTR + formatPercent(bps) : formatPercent(bps)),
    date: (iso: string) => (isAr ? arDate.format(new Date(iso)) : formatDate(iso)),
    dateTime: (iso: string) =>
      isAr ? `${arDate.format(new Date(iso))}، ${arTime.format(new Date(iso))}` : formatDateTime(iso),
    month: (month: string) => monthFormat[lang].format(new Date(`${month}-01T00:00:00Z`)),
    list: (items: string[]) => items.join(isAr ? "، " : ", "),
    seed: (text: string) => (arabic && Object.hasOwn(arabic.seed, text) ? arabic.seed[text] : text),
  });
}

/** For the admin side, receipts and PDFs, which are always in English. */
export const EN = makeTranslator();
