import type { GoalKey } from "../planner";
import type { Publication } from "../stories";
import type { PublicationTier } from "../supabase/types";
import { forms, NUMBER_WORDS, plainWord, readAmounts, simplify, tokenize, typos, type Token } from "./text";
import {
  CONCEPTS, EVERYDAY, FAMOUS_ELSEWHERE, LANGUAGE_WORDS, LAST_MONTH, MARKETS, MONTH_WORDS, PUBLICATION_WORDS,
  SECTOR_WORDS, THIS_MONTH, type Concept,
} from "./words";

/** What a question can be about. Fixed rules only: the same question always gives the same topic. */
export const TOPICS = [
  "balance", "hold", "status", "request", "find", "plan", "topup", "rewards", "discounts", "refund", "not_published",
  "cancel", "expiry", "statement", "transactions", "receipt", "payment_problem", "invite", "account", "close_account", "emails", "password", "vat",
  "guarantee", "human", "who", "how", "duration", "compare", "notifications", "language", "turn_off", "included",
  "meaning", "privacy", "edit", "others", "rules", "greet", "thanks", "help",
] as const;
export type Topic = (typeof TOPICS)[number];

export type Filters = {
  tier: PublicationTier | null;
  sector: string | null;
  market: string | null;
  language: string | null;
  maxFils: number | null;
  canAfford: boolean;
};

/** What the last question was about, so "and in Arabic?" and "10k" make sense. It only holds these few fields. */
export type Context = Filters & { topic: "find" | "plan" | "topup"; goal: GoalKey | null };

export type Understood = Filters & {
  /** Null when she isn't sure. */
  topic: Topic | null;
  /** What the words could be about, for the buttons when she isn't sure. */
  hints: Topic[];
  goal: GoalKey | null;
  amountFils: number | null;
  publications: Publication[];
  /** A publication they named that isn't on our list. */
  unlisted: string | null;
  /** A sector or market we know the word for, but no publication has. */
  missing: { sector: string | null; market: string | null };
  sort: "cheap" | "fast" | null;
  /** "over 5,000": prices can only be limited from above. */
  isMinimum: boolean;
  /** "2026-12" */
  month: string | null;
  code: string | null;
  wantsAll: boolean;
  /** The words, for finding a story by its title. */
  words: string[];
};

type Phrase = string[];
const phrases = (items: readonly string[]): Phrase[] => items.map((item) => simplify(item).map(plainWord));
const mapValues = <K extends string, V, R>(record: Record<K, V>, change: (value: V) => R) =>
  Object.fromEntries(Object.entries<V>(record).map(([key, value]) => [key, change(value)])) as Record<K, R>;

const CONCEPT_PHRASES = mapValues(CONCEPTS, phrases);
const SECTOR_PHRASES = mapValues(SECTOR_WORDS, phrases);
const PUBLICATION_PHRASES = mapValues(PUBLICATION_WORDS, phrases);
const MARKET_PHRASES = MARKETS.map(({ names, words }) => ({ names, phrases: phrases(words) }));
const LANGUAGE_PHRASES = LANGUAGE_WORDS.map(({ names, words }) => ({ names, phrases: phrases(words) }));
const MONTH_PHRASES = MONTH_WORDS.map(phrases);
const [LAST_MONTH_PHRASES, THIS_MONTH_PHRASES] = [phrases(LAST_MONTH), phrases(THIS_MONTH)];
const FAMOUS_PHRASES = phrases(FAMOUS_ELSEWHERE);

const VOCABULARY = new Set(
  [
    ...Object.values<Phrase[]>(CONCEPT_PHRASES), ...Object.values<Phrase[]>(SECTOR_PHRASES), ...Object.values<Phrase[]>(PUBLICATION_PHRASES),
    ...MARKET_PHRASES.map((item) => item.phrases), ...LANGUAGE_PHRASES.map((item) => item.phrases), ...MONTH_PHRASES,
    LAST_MONTH_PHRASES, THIS_MONTH_PHRASES, FAMOUS_PHRASES,
  ].flat(2).concat(simplify(EVERYDAY.join(" ")).map(plainWord), NUMBER_WORDS),
);
const EVERYDAY_WORDS = new Set(simplify(EVERYDAY.join(" ")).map(plainWord));

const isKnown = (word: string, extra: Set<string>) =>
  /^\d/.test(word) || [...forms(word)].some((form) => VOCABULARY.has(form) || extra.has(form));

/** The word that was probably meant, or null. Short words are never changed. */
function repair(word: string, extra: Set<string>): string | null {
  if (/\d/.test(word)) return null;
  let best: string | null = null;
  let fewest = 3;
  // The whole word first. In Arabic the mistake can also be in a word with an ending.
  for (const stem of new Set([plainWord(word), ...forms(word)])) {
    const max = Math.min(stem.length >= 8 ? 2 : stem.length >= 4 ? 1 : 0, fewest - 1);
    if (!max) continue;
    for (const known of [...VOCABULARY, ...extra]) {
      // Short words are too close to each other, like "gold" and "hold".
      if (known.length < 4 || (stem.length < 6 && known[0] !== stem[0])) continue;
      const count = typos(stem, known, max);
      if (count <= max && count < fewest) [best, fewest] = [known, count];
    }
  }
  return best;
}

/** Every place where one of these phrases is written. */
function places(tokens: Set<string>[], list: Phrase[]): { from: number; to: number }[] {
  const found: { from: number; to: number }[] = [];
  for (const phrase of list) {
    if (!phrase.length) continue;
    for (let from = 0; from + phrase.length <= tokens.length; from++)
      if (phrase.every((word, index) => tokens[from + index].has(word))) found.push({ from, to: from + phrase.length });
  }
  return found;
}

const longest = (found: { from: number; to: number }[]) => found.sort((a, b) => b.to - b.from - (a.to - a.from))[0];

/** Finds the name in the list by one of its spellings. */
const listed = (options: string[], names: string[]) =>
  options.find((option) => names.some((name) => name.toLowerCase() === option.trim().toLowerCase())) ?? null;

const WALLET_WORDS = /^(balance|wallet|credit|funds|statement|account|transactions?|history|receipts?|invoices?|رصيد|محفظه|حساب|كشف|معاملات|فواتير|محفظت)$/;
const LINKING = /^(of|for|شركه|حق|مال|تبع|العميل|عميل)$/;

export function understand(
  question: string,
  {
    publications,
    companyName,
    context = null,
    thisMonth,
  }: { publications: Publication[]; companyName: string; context?: Context | null; thisMonth: string },
): Understood {
  const typed: Token[] = tokenize(question.slice(0, 300));
  const names = publications.map((publication) => ({
    publication,
    phrases: [simplify(publication.name).map(plainWord), ...(PUBLICATION_PHRASES[publication.name] ?? [])],
  }));
  const options = {
    sectors: [...new Set(publications.flatMap(({ sectors }) => sectors))],
    markets: [...new Set(publications.flatMap(({ markets }) => markets))],
    languages: [...new Set(publications.flatMap(({ languages }) => languages))],
  };
  const extra = new Set([
    ...names.flatMap((item) => item.phrases.flat()),
    ...simplify(companyName).map(plainWord),
    ...simplify([...options.sectors, ...options.markets, ...options.languages].join(" ")),
  ]);

  const unknown: boolean[] = [];
  const words = typed.map(({ text }, index) => {
    if (isKnown(text, extra)) return text;
    const repaired = repair(text, extra);
    unknown[index] = repaired === null;
    return repaired ?? text;
  });
  let tokens = words.map(forms);
  const hide = (from: number, to: number) => {
    tokens = tokens.map((token, index) => (index >= from && index < to ? new Set<string>() : token));
  };

  // Amounts and names first, so "Campaign Middle East" isn't a campaign and "10k" isn't a word.
  const amounts = readAmounts(words);
  const isIncluded = places(tokens, CONCEPT_PHRASES.included);
  const mentioned: { publication: Publication; from: number; to: number }[] = [];
  for (const item of names) {
    const best = longest(
      places(tokens, item.phrases).filter(({ from, to }) => !isIncluded.some((other) => from < other.to && to > other.from)),
    );
    // "what's on hold?" and "what's on my wallet" aren't about the magazine.
    const next = best && words[best.to];
    if (item.publication.name === "What's On" && next && /^(hold|my|the|your|our|today)$/.test(next) && !/^in/.test(words[best.from - 1] ?? "")) continue;
    // بيان and بياناتي are other words. The newspaper has ال.
    if (best && item.publication.name === "Al Bayan" && best.to - best.from === 1 && /بيان/.test(words[best.from]) && !/لبيان$/.test(words[best.from])) continue;
    if (best) mentioned.push({ publication: item.publication, ...best });
  }
  // "Gulf Business" and "Arabian Business" share a word, so the longest one at a place counts.
  const named = mentioned.filter(
    (item) => !mentioned.some((other) => other !== item && other.from <= item.from && other.to >= item.to && other.to - other.from > item.to - item.from),
  );
  const own = longest(places(tokens, [simplify(companyName).map(plainWord)]));
  const famous = longest(places(tokens, FAMOUS_PHRASES).filter(({ from, to }) => !named.some((item) => from < item.to && to > item.from)));

  const isOthers = namesSomeoneElse(question, typed, words, unknown, Boolean(own), named.length > 0);
  for (const { from, to } of [...amounts, ...named, ...(own ? [own] : []), ...(famous ? [famous] : [])]) hide(from, to);

  const has = (...concepts: Concept[]) => concepts.some((concept) => places(tokens, CONCEPT_PHRASES[concept]).length > 0);
  const isIn = (list: Phrase[]) => places(tokens, list).length > 0;

  const all = words.join(" ");
  // "I want to get published" is a wish, "will it be published" is about a story.
  const isWish = /(get|getting|be) (published|featured)/.test(all) && !/(^| )(my|will|it)( |$)/.test(all);
  const isStoryState = !isWish && has("isLive", "isRunning", "isDraft");

  // Filters ---------------------------------------------------------------
  const isBusinessSector = isIn(SECTOR_PHRASES.Business);
  const isMyBusiness = /(^| )(my|our|own|small) business( |$)/.test(all);
  const tier: PublicationTier | null = has("tier_1")
    ? "tier_1"
    : has("business_type") && !isMyBusiness && !isBusinessSector
      ? "business"
      : has("digital")
        ? "digital"
        : null;
  const isInTheApp = /(^| )(the|this|your) (app|website|site)( |$)/.test(all);
  const sectorNames = [...new Set([...Object.keys(SECTOR_PHRASES), ...options.sectors])];
  const sectorFound = sectorNames
    .map((name) => ({ name, place: longest(places(tokens, [...(SECTOR_PHRASES[name] ?? []), ...(name === "Business" || name === "Media" ? [] : [simplify(name)])])) }))
    .filter(({ name, place }) => place && !(name === "Technology" && isInTheApp))
    .sort((a, b) => b.place.to - b.place.from - (a.place.to - a.place.from))[0]?.name;
  // The lists take one at a time. "English or Arabic" is the same as both.
  const only = <I,>(items: I[]): I | undefined => (items.length === 1 ? items[0] : undefined);
  const marketsFound = MARKET_PHRASES.filter((item) => isIn(item.phrases));
  const languagesFound = LANGUAGE_PHRASES.filter((item) => isIn(item.phrases));
  const [marketFound, languageFound] = [only(marketsFound), only(languagesFound)];
  const sector = sectorFound ? listed(options.sectors, [sectorFound]) : null;
  const market = marketFound
    ? listed(options.markets, marketFound.names)
    : (options.markets.find((name) => !marketsFound.length && isIn([simplify(name)])) ?? null);
  const language = languageFound
    ? listed(options.languages, languageFound.names)
    : (options.languages.find((name) => !languagesFound.length && isIn([simplify(name)])) ?? null);

  const goal: GoalKey | null = has("investors")
    ? "investors"
    : has("trust")
      ? "trust"
      : has("arabicReaders")
        ? "arabic"
        : has("growth") && marketFound?.names.includes("KSA")
          ? "ksa"
          : has("launch")
            ? "launch"
            : null;

  // An amount after "from", "between" or "over" isn't a highest price.
  const amountFils = amounts.length ? Math.max(...amounts.map(({ fils }) => fils)) : null;
  const isMinimum = amounts.length === 1 && has("overPrice");
  const base = {
    tier, sector, market, language, goal, amountFils, isMinimum,
    canAfford: has("afford") && amountFils === null,
    publications: named.map(({ publication }) => publication),
    unlisted: null as string | null,
    missing: {
      sector: sectorFound && !sector ? sectorFound : null,
      market: marketFound && !market ? marketFound.names[0] : null,
    },
    sort: has("cheap") ? ("cheap" as const) : has("fast") ? ("fast" as const) : null,
    month: readMonth(tokens, words, thisMonth),
    code: readCode(question),
    wantsAll: has("everything"),
    maxFils: null as number | null,
    words,
  };
  const hasFilter = Boolean(tier || sector || market || language || base.missing.sector || base.missing.market);
  const isNamed = named.length > 0;
  const wantsPlace = has("request", "whereTo", "find", "price", "cheap", "fast", "story", "afford");
  if (famous && !isNamed) base.unlisted = typed.slice(famous.from, famous.to).map(({ raw }) => raw).join(" ");
  else if (!isNamed) base.unlisted = readUnlisted(typed, words, unknown);

  const pick = (topic: Topic | null, more: Partial<Understood> = {}): Understood => ({ ...base, topic, hints: [], ...more });
  const unsure = (): Understood => ({ ...base, topic: null, hints: hintsFrom(has, isNamed || Boolean(base.unlisted), hasFilter) });
  const find = () => pick("find", { maxFils: isMinimum ? null : amountFils });

  // Rules, the clearest first ----------------------------------------------
  if (isOthers) return pick("others");
  if (has("send") && has("credit", "topup") && has("others", "invite") && !has("rewards")) return unsure();
  if (has("others") && !has("password") && !(has("invite") && !has("balance", "status"))) return pick("others");
  if (has("trick")) return pick("rules");
  if (has("negation") && has("refund", "cancel", "topup", "request", "plan") && !has("notPublished")) return unsure();
  if (has("password")) return pick("password");
  if (has("privacy")) return pick("privacy");
  if (has("language")) return pick("language");
  if (has("turnOff")) return pick("turn_off");
  if (has("who") && !has("guarantee")) return pick("who");
  if (has("emails") && !has("refund")) return pick("emails");
  if (has("paying") && has("problem") && !has("story")) return pick("payment_problem");
  if (has("cancel") && !has("refund")) return pick(has("account") ? "close_account" : "cancel");
  if (has("guarantee")) return pick("guarantee");
  if (has("notPublished")) return pick(has("status") && !has("refund") ? "status" : "not_published");
  if (has("refund")) return pick("refund");
  if (has("meaning") && isStoryState && !isNamed) return pick("meaning");
  if (has("how") && !isNamed) return pick("how");
  if (has("invite")) return pick("invite");
  if (has("statement")) return pick("statement");
  if (has("receipt")) return pick("receipt");
  if (has("expiry")) return pick("expiry");
  if (has("vat")) return pick("vat");
  if (has("compare") && !has("plan")) return pick("compare");
  if (has("package") && !has("plan")) return pick("topup");
  if (base.code || (has("discount") && !has("free"))) return pick("discounts");
  if (has("free") && has("mine") && has("free", "rewards") && !has("credit", "balance", "topup")) return pick("rewards");
  if (has("free") && !has("credit", "balance", "topup") && !hasFilter) return pick("rewards");
  if (has("rewards") && !has("tier_1")) return pick("rewards");
  if (has("included")) return pick("included");
  if (has("plan") || (goal && (amountFils !== null || !isNamed)))
    return pick("plan", { goal: goal ?? (marketFound?.names.includes("KSA") ? "ksa" : language === "Arabic" ? "arabic" : null) });
  if (has("duration") && !has("balance", "credit")) return pick("duration");
  if (has("whereTo") || (has("where") && has("publishing") && !/where (is|are)/.test(all) && !isNamed)) return find();
  if (has("edit") && (has("story", "request", "isDraft") || isNamed)) return pick("edit");
  if (has("status") && (has("story") || isNamed || isStoryState)) return pick("status");
  const isAdding = /(^| )(add|put|load) /.test(all) && (amountFils !== null || has("credit", "balance"));
  if ((has("topup") || isAdding) && !isNamed) return pick("topup");
  if (has("hold") && !isNamed) return pick("hold");
  if (isStoryState && (has("story", "mine") || isNamed)) return pick("status");
  if (isStoryState && has("story", "isLive") && !hasFilter && !base.unlisted && has("publishing") && !has("want", "price")) return pick("status");
  if (isNamed || base.unlisted) return pick("request");
  if (has("transactions")) return pick("transactions");
  if (has("balance") && !has("afford")) return pick("balance");
  if (has("credit", "balance") && has("price", "mine") && !hasFilter && !has("afford")) return pick("balance");
  if (has("notifications")) return pick("notifications");
  if ((hasFilter && (wantsPlace || amountFils !== null)) || base.sort || has("afford") || (has("find", "story") && amountFils !== null)) return find();
  if (amountFils !== null && has("spend", "request")) return find();
  if (has("human")) return pick("human");
  if (has("storyAbout") && !/(my|our) \w+ about/.test(all)) return pick("request");
  if (has("price") && has("request")) return find();
  if (has("request") || (has("want") && has("story"))) return pick("request");
  if (has("find") && has("story") && has("mine")) return pick("status");
  if (has("find") && !has("credit", "account") && isIn(phrases(["publications", "publication", "magazines", "newspapers", "outlets", "media", "وسائل", "وسايل", "مجلات", "صحف", "جرايد", "مواقع", "منصات", "ناشرين"]))) return find();
  if (has("price") && has("story")) return find();
  if (has("story") && has("mine", "status")) return pick("status");
  if (has("account")) return pick("account");

  // "and in Arabic?" or "10k" after a question about the same thing.
  if (context && typed.length <= 8 && (hasFilter || amountFils !== null || goal)) {
    const kept = {
      tier: tier ?? context.tier,
      sector: sector ?? context.sector,
      market: market ?? context.market,
      language: language ?? context.language,
      canAfford: context.canAfford && amountFils === null,
      goal: goal ?? context.goal,
    };
    return pick(context.topic, {
      ...kept,
      maxFils: context.topic === "find" && !isMinimum ? (amountFils ?? context.maxFils) : null,
      amountFils: amountFils ?? (context.topic === "find" ? null : context.maxFils),
    });
  }
  if (hasFilter && typed.length <= 4) return find();
  if (has("help")) return pick("help");
  if (typed.length <= 6 && has("greet")) return pick("greet");
  if (typed.length <= 8 && has("thanks")) return pick("thanks");
  return unsure();
}

/** The nearest topics for the words that were understood, best first. */
function hintsFrom(has: (...concepts: Concept[]) => boolean, isNamed: boolean, hasFilter: boolean): Topic[] {
  const near: [boolean, Topic][] = [
    [has("cancel"), "cancel"],
    [has("refund"), "refund"],
    [has("topup"), "topup"],
    [has("plan"), "plan"],
    [has("credit", "balance"), "balance"],
    [has("credit"), "topup"],
    [has("credit"), "expiry"],
    [has("hold"), "hold"],
    [isNamed || hasFilter || has("find", "price"), "find"],
    [has("story", "request", "status", "isLive", "isRunning", "isDraft"), "status"],
    [has("story", "request"), "request"],
    [has("rewards", "free"), "rewards"],
  ];
  return [...new Set(near.filter(([isNear]) => isNear).map(([, topic]) => topic))];
}

/** "Noor Skin's balance", "balance of Noor Skin", "رصيد نور سكن". Their own company is fine. */
function namesSomeoneElse(question: string, typed: Token[], words: string[], unknown: boolean[], isOwn: boolean, isPublication: boolean): boolean {
  if (isOwn) return false;
  const owner = /((?:[\p{L}\d&.-]+\s+){0,5}[\p{L}\d&.-]+)['’]s?\s+(?:\p{L}+\s+)?(?:balance|wallet|credit|money|stor(?:y|ies)|statement|account|transactions?|receipts?|invoices?|discounts?|details|spending|password|refund)/iu.exec(question)?.[1];
  if (owner) {
    const name = simplify(owner);
    const start = name.findLastIndex((word) => EVERYDAY_WORDS.has(word) || /^(show|find|check|is|for|of|refund|cancel|open)$/.test(word));
    const rest = name.slice(start + 1);
    const isMine = start >= 0 && /^(my|our|this|the)$/.test(name[start]) && rest.every((word) => VOCABULARY.has(word));
    if (rest.length && !isMine && !isPublication) return true;
  }
  return words.some((word, index) => {
    if (![...forms(word)].some((form) => WALLET_WORDS.test(form))) return false;
    const isMine = /^(my|our|the)$/.test(words[index - 1] ?? "") || /[^ ]{3,}ي$/.test(word);
    let next = index + 1;
    while (next < words.length && LINKING.test(words[next])) next++;
    if (isMine) return next > index + 1 && unknown[next];
    if (unknown[next] && (next > index + 1 || word !== "credit" || /^\p{Lu}/u.test(typed[next].raw))) return true;
    // "noor skin balance": in English the name comes first.
    const isAfterName = unknown[index - 1] || (unknown[index - 2] && !EVERYDAY_WORDS.has(words[index - 1]));
    return /[a-z]/.test(word) && isAfterName;
  });
}

/** "get into Forbes": a name right after the words for being published somewhere. */
function readUnlisted(typed: Token[], words: string[], unknown: boolean[]): string | null {
  for (let index = 1; index < words.length; index++) {
    const isPlace =
      (/^into$/.test(words[index - 1]) ||
        (/^(in|on|by|في)$/.test(words[index - 1]) &&
          /^(featured|published|publish|appear|be|get|getting|story|stories|article|coverage|mentioned|خبر|خبري|خبرنا|انشر|ننشر|نشر|اظهر|اطلع|اكون|انزل|مقال)$/.test(words[index - 2] ?? "")));
    // "in the X", "في مجلة X"
    const isAfterKind = /^(the|مجله|جريده|صحيفه|موقع)$/.test(words[index - 1]) && /^(in|into|on|في)$/.test(words[index - 2] ?? "");
    if (!(isPlace || (isAfterKind && index > 2)) || !unknown[index]) continue;
    let end = index + 1;
    while (end < words.length && unknown[end] && end - index < 4) end++;
    return typed.slice(index, end).map(({ raw }) => raw).join(" ");
  }
  return null;
}

/** "statement for November" is the last November there was. */
function readMonth(tokens: Set<string>[], words: string[], thisMonth: string): string | null {
  const [year, month] = thisMonth.split("-").map(Number);
  const format = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
  if (places(tokens, LAST_MONTH_PHRASES).length) return month === 1 ? format(year - 1, 12) : format(year, month - 1);
  if (places(tokens, THIS_MONTH_PHRASES).length) return thisMonth;
  const index = MONTH_PHRASES.findIndex((names) => places(tokens, names).length > 0);
  if (index < 0) return null;
  const typedYear = Number(words.find((word) => /^20[2-3]\d$/.test(word)));
  return format(typedYear || (index + 1 > month ? year - 1 : year), index + 1);
}

/** A code is written in capitals or has a number in it, right after the word for code. */
function readCode(question: string): string | null {
  const code = /(?:\b(?:promo\s*code|code|coupon|voucher|promo)|كود|الكود|رمز|الرمز|كوبون)\s*[:"“']?\s*([A-Za-z0-9-]{3,30})\b/iu.exec(question)?.[1];
  return code && (/\d/.test(code) || code === code.toUpperCase()) && /[A-Za-z]/.test(code) ? code.toUpperCase() : null;
}
