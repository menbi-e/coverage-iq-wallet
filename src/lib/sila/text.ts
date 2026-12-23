import { westernDigits } from "../i18n";

/** Different ways to type the same Arabic letter, small marks and capitals all become one form. */
function sameLetters(text: string): string {
  return westernDigits(text.normalize("NFKC"))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
    .toLowerCase()
    .normalize("NFD")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/\p{M}|[ـء'’‘`´\u200b-\u200f\u2060-\u2069]/gu, "")
    .replace(/[ىی]/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[گک]/g, "ك")
    .replace(/پ/g, "ب")
    .replace(/ڤ/g, "ف")
    .replace(/چ/g, "ج");
}

export type Token = { text: string; raw: string };

/** "Top-up 10,000AED!" → top, up, 10000, aed. `raw` is how the person wrote it. */
export function tokenize(text: string): Token[] {
  const words = text.match(/[\p{L}\p{M}\p{N}'’‘`´٫٬.,ـ\u200c\u200d]+/gu) ?? [];
  return words.flatMap((raw) =>
    (
      sameLetters(raw)
        // NFD split أ into two characters, so what is left of the marks is gone now.
        .replace(/(\d),(?=\d{3}(\D|$))/g, "$1")
        .match(/\d+(?:\.\d+)?|\p{L}+/gu) ?? []
    ).map((piece) => ({
      // "heeelp" and "رصييييد". Nobody needs the same letter three times.
      text: piece.replace(/(\p{L})\1{2,}/gu, "$1"),
      raw: raw.replace(/^[.,'’]+|[.,'’]+$/g, ""),
    })),
  );
}

export const simplify = (text: string) => tokenize(text).map((token) => token.text);

const BEGINNINGS = ["", "ال", "لل", "وال", "بال", "فال", "كال", "عال", "هال", "ولل", "و", "ف", "ب", "ل", "ك", "ول", "وب", "ت", "ن", "ي"];
const ENDINGS = ["", "ي", "ك", "كم", "نا", "ه", "ها", "هم", "ات", "اتي", "اتنا", "ين", "ان", "ون", "ني", "لي", "و", "وا"];
const isArabic = (word: string) => /[\u0600-\u06ff]/.test(word);

/** The word itself, and what is left without common beginnings and endings. */
export function forms(word: string): Set<string> {
  const found = new Set([word]);
  if (isArabic(word)) {
    for (const beginning of BEGINNINGS) {
      if (!word.startsWith(beginning)) continue;
      const rest = word.slice(beginning.length);
      for (const ending of ENDINGS) {
        if (!rest.endsWith(ending)) continue;
        const stem = ending ? rest.slice(0, -ending.length) : rest;
        if (stem.length < 3) continue;
        found.add(stem);
        // محفظتي is محفظه with an ending.
        if (ending && stem.endsWith("ت")) found.add(`${stem.slice(0, -1)}ه`);
      }
    }
  } else if (word.length > 3) {
    if (/[^s]s$/.test(word)) found.add(word.slice(0, -1));
    if (word.endsWith("ing") && word.length > 5) found.add(word.slice(0, -3)).add(`${word.slice(0, -3)}e`);
  }
  return found;
}

/** Words in our lists are kept without ال, and forms() takes it off what people type. */
export const plainWord = (word: string) => (/^ال.{3,}/.test(word) ? word.slice(2) : word);

/** How many letters are wrong, missing, extra or swapped. Stops counting above `max`. */
export function typos(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const isSame = a[i - 1] === b[j - 1];
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (isSame ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    if (Math.min(...next) > max) return max + 1;
    [before, row] = [row, next];
  }
  return row[b.length];
}

const SMALL: Record<string, number> = {};
const words = (value: number, text: string) => text.split(" ").forEach((word) => (SMALL[word] = value));
words(1, "one واحد");
words(2, "two اثنين اثنان");
words(3, "three ثلاثه ثلاث تلات تلاته ثلاثت");
words(4, "four اربعه اربع اربعت");
words(5, "five خمسه خمس خمست");
words(6, "six سته ست");
words(7, "seven سبعه سبع سبعت");
words(8, "eight ثمانيه ثمان ثماني تمان تمانيه ثمنيه");
words(9, "nine تسعه تسع تسعت");
words(10, "ten عشره عشر عشرت");
words(11, "eleven احدعشر حدعشر");
words(12, "twelve اثناعشر اثنعشر طنعشر");
words(13, "thirteen");
words(14, "fourteen");
words(15, "fifteen خمستعش خمسطعش خمسطعشر خمستاشر");
words(16, "sixteen");
words(17, "seventeen");
words(18, "eighteen");
words(19, "nineteen");
words(20, "twenty عشرين عشرون");
words(30, "thirty ثلاثين ثلاثون تلاتين");
words(40, "forty fourty اربعين اربعون");
words(50, "fifty خمسين خمسون");
words(60, "sixty ستين ستون");
words(70, "seventy سبعين سبعون");
words(80, "eighty ثمانين ثمانون تمانين");
words(90, "ninety تسعين تسعون");
words(200, "ميتين مايتين ميتان مايتان");
words(300, "ثلاثميه ثلاثمايه");
words(400, "اربعميه اربعمايه");
words(500, "خمسميه خمسمايه");
words(2_000, "الفين الفان");
const TIMES: Record<string, number> = {
  hundred: 100, ميه: 100, مايه: 100,
  thousand: 1_000, thousands: 1_000, k: 1_000, grand: 1_000, thousnad: 1_000, thousend: 1_000, الف: 1_000, الاف: 1_000, تلاف: 1_000, الفا: 1_000,
  million: 1_000_000, m: 1_000_000, مليون: 1_000_000,
};
/** One word in the Gulf: عشرتلاف. */
const JOINED = /^(.{3,5}ت)(?:ا)?(?:لاف|الاف)$/;
const CURRENCY = new Set(["aed", "dirham", "dirhams", "dhs", "dh", "درهم", "دراهم"]);
/** These need a number in front, or they are just a word. */
const ONLY_AFTER_NUMBER = new Set(["k", "m", "grand"]);

export const NUMBER_WORDS = [...Object.keys(SMALL), ...Object.keys(TIMES), ...CURRENCY];

export type Amount = { fils: number; from: number; to: number };

/** "10k", "ten thousand", "عشرة آلاف" and "١٠٬٠٠٠" are all 10,000 AED. Small numbers without a currency aren't money. */
export function readAmounts(tokens: string[]): Amount[] {
  const found: Amount[] = [];
  const valueOf = (word: string | undefined): { value?: number; times?: number } => {
    if (!word) return {};
    if (/^\d/.test(word)) return { value: Number(word) };
    // "and" and "with" are part of the word in Arabic: وعشرين, بخمسين.
    for (const bare of [word, word.length > 3 ? word.replace(/^(?:وب|[وبل])/, "") : word]) {
      if (Object.hasOwn(SMALL, bare)) return { value: SMALL[bare] };
      if (Object.hasOwn(TIMES, bare)) return { times: TIMES[bare] };
      const joined = JOINED.exec(bare)?.[1];
      if (joined && Object.hasOwn(SMALL, joined)) return { value: SMALL[joined] * 1_000 };
    }
    return {};
  };

  for (let index = 0; index < tokens.length; index++) {
    // "half a million" and "نص مليون"
    const isHalf = /^(half|نص|نصف)$/.test(tokens[index]);
    const start = isHalf ? index + (tokens[index + 1] === "a" ? 2 : 1) : index;
    const first = valueOf(tokens[start]);
    if (first.value === undefined && (first.times === undefined || (!isHalf && ONLY_AFTER_NUMBER.has(tokens[start])))) continue;
    if (isHalf && first.times === undefined) continue;

    let total = 0;
    let current: number | null = isHalf ? 0.5 : null;
    let isBig = false;
    let lastWasDigits = false;
    let at = start;
    for (; at < tokens.length; at++) {
      const { value, times } = valueOf(tokens[at]);
      if (value !== undefined) {
        const isDigits = /^\d/.test(tokens[at]);
        // "3000 5000" are two amounts, and "10 000" is one.
        if (isDigits && lastWasDigits) {
          if (!/^\d{3}$/.test(tokens[at]) || current === null || current >= 1_000) break;
          current = current * 1_000 + value;
          continue;
        }
        if (isDigits && current !== null) break;
        current = (current ?? 0) + value;
        lastWasDigits = isDigits;
      } else if (times !== undefined) {
        isBig = true;
        lastWasDigits = false;
        if (times === 100) current = (current ?? 1) * 100;
        else {
          total += (current ?? 1) * times;
          current = null;
        }
      } else if (/^(and|و)$/.test(tokens[at]) && at > start && valueOf(tokens[at + 1]).value !== undefined && !/^\d/.test(tokens[at + 1]))
        continue;
      else break;
    }
    const amount = total + (current ?? 0);
    const hasCurrency = CURRENCY.has(tokens[at]);
    if (hasCurrency) at++;
    const isYear = !hasCurrency && !isBig && at - start === 1 && amount >= 2020 && amount <= 2039;
    if (Number.isFinite(amount) && amount > 0 && amount < 1_000_000_000 && !isYear && (isBig || hasCurrency || amount >= 100))
      found.push({ fils: Math.round(amount * 100), from: index, to: at });
    index = Math.max(at - 1, index);
  }
  return found;
}
