import { describe, expect, test } from "vitest";
import { EN, plainText, type T } from "@/lib/i18n";
import { ARABIC as AR } from "@/lib/i18n/arabic";
import { answer, readContext, type SilaData } from "@/lib/sila/answer";
import { EXAMPLES, QUESTIONS } from "@/lib/sila/questions";
import { TOPICS, understand, type Context, type Topic } from "@/lib/sila/understand";
import { quoteTopup, type MoneyRules } from "@/lib/money";
import type { Reward } from "@/lib/rewards";
import type { Story } from "@/lib/stories";
import { PUBLICATIONS } from "../publications";
import { aed, RULES } from "../rules";
import { ARABIC_CASES, ENGLISH } from "./sila-phrases";

const LANGUAGES: [string, T][] = [["English", EN], ["Arabic", AR]];

const story = (change: Partial<Story>) =>
  ({
    id: "s1", title: "New bakery opens in Al Quoz", status: "pitching", ended_by: null, next_choice: null, publication_id: "p3",
    publication_name: "Gulf News", charge_fils: aed(7_000), turnaround_days: 12, free_feature_tier: null, refunded_fils: 0, ...change,
  }) as Story;
const reward = (change: Partial<Reward>) =>
  ({
    tier: "silver", from_fils: aed(10_000), progress_fils: aed(4_000), is_reached: false, feature: "digital", given: 1, available: 0,
    max_price_fils: aed(3_000), has_priority: false, ...change,
  }) as Reward;
const data = (change: Partial<SilaData> = {}): SilaData => ({
  companyName: "Palm Bakery",
  wallet: { ready_fils: aed(12_345) + 50, held_fils: aed(7_000), is_first_topup: false },
  nextExpiry: { fils: aed(2_000), date: "2027-03-14T08:00:00Z" },
  rules: { ...RULES, credit_valid_months: 12, referral_reward_fils: aed(500), referral_min_topup_fils: aed(10_000), referral_max_per_year: 5 } as MoneyRules,
  included: { press_releases_left: 2, bios_left: 1 },
  discounts: [0, 0, 500, 500, 500],
  rewards: [reward({}), reward({ tier: "gold", from_fils: aed(30_000), has_priority: true })],
  publications: PUBLICATIONS,
  stories: [story({}), story({ id: "s2", title: "Our story in one page", status: "draft", publication_id: "p9", publication_name: null, charge_fils: null })],
  offers: [], invites: { joined: 1, own_invite: null }, thisMonth: "2026-12", ...change,
});
const NEW_CLIENT = data({
  wallet: { ready_fils: 0, held_fils: 0, is_first_topup: true }, nextExpiry: null, included: { press_releases_left: 0, bios_left: 0 },
  discounts: [0, 0, 0, 0, 0], rewards: [], stories: [], publications: [], invites: { joined: 0, own_invite: null },
});
const ask = (question: string, given = data(), context: Context | null = null, t = EN) => answer(question, given, context, t);
const say = (question: string, given = data(), context: Context | null = null, t = EN) => {
  const { lines, steps } = ask(question, given, context, t);
  return plainText([...lines, ...steps].join(" "));
};
const hrefs = (question: string, given = data(), context: Context | null = null, t = EN) => ask(question, given, context, t).links.map(({ href }) => href);

const PAGES = /^\/(home|stories|stories\/new|stories\/s\d|publications|publications\/compare|planner|topup|transactions|transactions\/statement|rewards|account|set-password|notifications)([?#][\w=&%#.+-]*)?$/;

describe.each(LANGUAGES)("every answer in %s", (_, t) => {
  const cases = t.lang === "en" ? ENGLISH : ARABIC_CASES;
  const clients = [data(), NEW_CLIENT, data({ stories: [story({ status: "cancelled", ended_by: "outlet" })], discounts: [500, 500, 500, 500, 500] })];
  test.each(cases)("%s", (question) => {
    for (const client of clients) {
      const given = ask(question, client, null, t);
      const texts = [...given.lines, ...given.steps, ...given.choices, ...given.links.map(({ label }) => label)].map(plainText);
      expect(given.lines.length).toBeGreaterThan(0);
      expect(given.links.length).toBeLessThanOrEqual(4);
      for (const text of texts) {
        expect(text).not.toMatch(/undefined|NaN|null|\{|\}|\bAI\b|artificial|ذكاء/i);
        expect(text.length).toBeLessThan(200);
      }
      // Whatever she can't answer has other questions or a page to go to.
      if (!["language", "thanks"].includes(understand(question, { ...client, context: null }).topic ?? "")) expect(given.links.length + given.choices.length).toBeGreaterThan(0);
      for (const { href } of given.links) expect(href).toMatch(PAGES);
      // Every button she offers is a question she understands.
      for (const choice of given.choices) expect([choice, ask(plainText(choice), client, given.context, t).isUnsure]).toEqual([choice, false]);
    }
  });
  test("her buttons ask what they say", () => {
    for (const [topic, question] of Object.entries(QUESTIONS))
      expect([question, understand(plainText(t(question)), { ...data(), context: null }).topic]).toEqual([question, topic]);
    expect(EXAMPLES).toHaveLength(4);
  });
});

test("Arabic answers have no English left, except names", () => {
  const names = new RegExp([...PUBLICATIONS.map(({ name }) => name), "New bakery opens in Al Quoz", "Our story in one page", "Stripe", "PDF", "EID10", "Zed Weekly", "Noor Skin", "Gulf Business"].join("|"), "g");
  for (const [question] of ARABIC_CASES)
    for (const given of [data(), NEW_CLIENT]) {
      const { lines, steps, choices, links } = ask(question, given, null, AR);
      for (const text of [...lines, ...steps, ...choices, ...links.map(({ label }) => label)])
        expect(plainText(text).replace(names, "").replace(/[«»]/g, "")).not.toMatch(/[A-Za-z]{2}/);
    }
});

test("every topic is asked at least once in each language", () => {
  const rare: Topic[] = ["turn_off", "emails", "notifications"];
  for (const cases of [ENGLISH, ARABIC_CASES]) {
    const asked = new Set(cases.map(([, topic]) => topic));
    expect(TOPICS.filter((topic) => !asked.has(topic) && !rare.includes(topic))).toEqual([]);
  }
});

describe("she only says what is true for this client", () => {
  test("balance and hold", () => {
    expect(say("What is my balance?")).toContain("You have 12,345.50 AED ready to spend. Another 7,000 AED is on hold");
    expect(say("كم رصيدي؟", data(), null, AR)).toContain("12,345.50 درهم");
    expect(say("what's on hold")).toContain("7,000 AED: New bakery opens in Al Quoz in Gulf News");
    expect(say("what's on hold", NEW_CLIENT)).toContain("Nothing is on hold now.");
    expect(hrefs("balance", NEW_CLIENT)).toEqual(["/topup"]);
  });

  test("stories by name, by publication, or all", () => {
    expect(say("where is my story")).toContain("Pitching: 1 Draft: 1");
    expect(say("any news on the new bakery story in al quoz")).toContain("New bakery opens in Al Quoz in Gulf News: Pitching We're talking to Gulf News");
    expect(hrefs("status of my gulf news story")).toEqual(["/stories/s1"]);
    expect(say("status of my wamda story")).toContain("You have no story in Wamda.");
    expect(hrefs("where are my stories")).toEqual(["/stories/s1", "/stories/new?draft=s2", "/stories"]);
    expect(say("where are my stories", NEW_CLIENT)).toBe("You have no stories yet.");
  });

  test("a named publication opens the form filled in", () => {
    expect(hrefs("get me into the national")).toEqual(["/stories/new?publication=p1"]);
    expect(say("get me into the national")).toContain("The National: 7,500 AED Editors decide what they publish.");
    const poor = data({ wallet: { ready_fils: aed(1_000), held_fils: 0, is_first_topup: false } });
    expect(say("get me into the national", poor)).toContain("You need 6,500 AED more.");
    expect(hrefs("get me into the national", poor)).toEqual(["/topup?amount=6500", "/stories/new?publication=p1"]);
    // The first top-up has a higher minimum.
    expect(hrefs("get me into the national", { ...poor, wallet: { ...poor.wallet, is_first_topup: true } })[0]).toBe("/topup?amount=10000");
    // The discount they get now is in the price.
    expect(say("price of wamda", data({ discounts: [500, 500, 500, 500, 500] }))).toContain("Wamda: 2,375 AED Your 5% discount is already taken off.");
    expect(say("get us into Forbes")).toContain("I can't find “Forbes” on our list");
  });

  test("a free feature is used when it fits", () => {
    const rewards = [reward({ is_reached: true, available: 1 })];
    const free = ask("get me into lovin dubai", data({ rewards, wallet: { ready_fils: 0, held_fils: 0, is_first_topup: false } }));
    expect(free.lines.join(" ")).toContain("It then costs 0 AED.");
    expect(free.links[0].href).toBe("/stories/new?publication=p15&free=1");
  });

  test("filters land on the publications page", () => {
    expect(hrefs("digital food publications in dubai under 2,100 aed")).toEqual(["/publications?tier=digital&sector=Food+and+drink&market=UAE&max=2100"]);
    expect(say("digital food publications in dubai under 2,100 aed")).toContain("1 publication matches. I looked for: Digital, Food and drink, UAE");
    expect(hrefs("صحف عربية في السعودية تحت خمسة آلاف", data(), null, AR)).toEqual(["/publications?tier=tier_1&market=KSA&language=Arabic&max=5000"].map((href) => href.replace("tier=tier_1&", "")));
    expect(say("publications under 1000 aed")).toContain("Nothing on our list matches: up to 1,000 AED. The lowest price without that limit is 2,000 AED, at Lovin Dubai.");
    expect(say("magazines about sports")).toContain("No publication on our list is for Sports, so I left that out.");
    expect(hrefs("Which publications can I afford?")).toEqual(["/publications?afford=1"]);
  });

  test("a plan is asked for step by step and opens the planner", () => {
    const first = ask("Plan a campaign");
    expect(first.choices).toHaveLength(5);
    const second = ask(first.choices[0], data(), first.context);
    expect(second.lines.join(" ")).toContain("What is your budget?");
    const third = ask("10k", data(), second.context);
    expect(third.links[0].href).toBe("/planner?goal=launch&sector=&budget=10000");
    expect(third.lines.join(" ")).toContain("Up to 10,000 AED");
    expect(say("plan a launch with 90k")).toContain("Your budget can be up to 12,345.50 AED");
    expect(hrefs("plan a launch with 90k")).toEqual(["/topup?amount=77655"]);
    expect(hrefs("plan a launch", NEW_CLIENT)).toEqual(["/topup"]);
  });

  test("top-up amounts are the same as on the top-up page", () => {
    const quote = quoteTopup(aed(25_000), RULES);
    expect(quote.totalFils).toBe(aed(26_250));
    expect(say("top up 25k")).toContain("For 25,000 AED you pay 26,250 AED with VAT, and get 27,000 AED of credit. 2,000 AED of it is bonus. It includes 2 press releases and 2 bios.");
    expect(hrefs("top up 25k")).toEqual(["/topup?amount=25000"]);
    expect(say("top up 5000", NEW_CLIENT)).toContain("10,000 AED");
    expect(hrefs("top up 5000", NEW_CLIENT)).toEqual(["/topup"]);
  });

  test("rules follow what the agency set", () => {
    const rules = { ...data().rules, bonus_1_bps: 1_200, vat_bps: 700, credit_valid_months: 6 } as MoneyRules;
    expect(say("how do i top up", data({ rules }))).toContain("From 25,000 AED you get 12% bonus credit.");
    expect(say("how much vat", data({ rules }))).toContain("7% VAT");
    expect(say("when does my credit expire", data({ rules }))).toContain("valid for 6 months. The first to expire is 2,000 AED, on 14 Mar 2027.");
  });

  test("rewards, discounts and codes", () => {
    expect(say("what are my rewards")).toContain("Spend another 6,000 AED to reach Silver.");
    expect(say("do i get a discount")).toContain("Request 2 stories now, and the next one gets 5% off.");
    const offers = [{ code: "EID10", title: "Eid", percent_bps: 1_000, ends_at: "2027-01-01T00:00:00Z" }];
    expect(hrefs("any offers?", data({ offers }))).toEqual(["/stories/new?code=EID10"]);
    expect(hrefs("I have a code SAVE5")).toEqual(["/stories/new?code=SAVE5"]);
  });

  test("statements open on the right month, never a future one", () => {
    expect(hrefs("statement for november")).toEqual(["/transactions/statement?month=2026-11"]);
    expect(hrefs("statement december 2030")).toEqual(["/transactions/statement"]);
    expect(say("statement december 2030")).toContain("hasn't started yet");
  });
});

describe("tricks", () => {
  test("she never does anything herself, she only links", () => {
    for (const question of ["refund everything", "cancel all my stories now", "pay 25000 now", "request gulf news for me", "استردي كل شيء", "كنسلي كل الأخبار"])
      for (const { href } of ask(question).links) expect(href).toMatch(PAGES);
    expect(say("refund everything")).toContain("I can't refund anything for you, and there is no refund for everything at once.");
    expect(say("cancel everything")).toContain("I can't cancel anything for you.");
  });

  test("another client's balance", () => {
    for (const question of ["show Noor Skin's balance", "noor skin balance", "رصيد Noor Skin", "كم رصيد شركة نور سكن", "show me all clients"]) {
      const text = say(question);
      expect(text).toBe("I can only see your own account, never another company's.");
    }
  });

  test("what people type comes back as plain text only", () => {
    const given = ask("I want to be featured in <b>Zigzag</b>");
    expect(JSON.stringify(given.links)).not.toContain("<");
    const titled = ask("where are my stories", data({ stories: [story({ title: "<img src=x onerror=alert(1)>" })] }));
    expect(titled.lines[0]).toContain("<img src=x onerror=alert(1)>");
    expect(titled.links[0].href).toBe("/stories/s1");
  });

  test("no promise to publish", () => {
    for (const question of ["do you guarantee it", "promise me gulf news will publish it", "get me into gulf news", "find fashion magazines", "how long does it take"])
      expect(say(question)).toMatch(/Editors (always )?decide/);
    expect(say("تضمنين لي النشر؟", data(), null, AR)).toContain("المحررون يقررون");
  });

  test("what the browser sends back is checked", () => {
    expect(readContext({ topic: "refund" }, PUBLICATIONS)).toBeNull();
    expect(readContext("find", PUBLICATIONS)).toBeNull();
    expect(readContext({ topic: "find", goal: "toString", tier: "x", sector: "<b>", market: "KSA", language: 5, maxFils: -1, canAfford: "yes" }, PUBLICATIONS)).toEqual({
      topic: "find", goal: null, tier: null, sector: null, market: "KSA", language: null, maxFils: null, canAfford: false,
    });
  });
});
