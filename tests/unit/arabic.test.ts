import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, test } from "vitest";
import { emailContent, renderEmail, type QueuedEmail } from "@/lib/email/content";
import { guideTip, type GuideData } from "@/lib/guide";
import { EN, plainText, westernDigits } from "@/lib/i18n";
import { AR } from "@/lib/i18n/ar";
import { AR_PLURALS } from "@/lib/i18n/ar-plurals";
import { ARABIC } from "@/lib/i18n/arabic";
import { madeText } from "@/lib/i18n/made";
import { EN_PLURALS } from "@/lib/i18n/plurals";
import { AR_SEED } from "@/lib/i18n/seed";
import { aed, RULES } from "../rules";

/** Names that stay in Latin letters. */
const NAMES = /Coverage IQ Wallet|Stripe|Google Drive|Dropbox|Excel|CSV|PDF|name@company\.com|https:\/\//g;
const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
const isArabic = (text: string) =>
  /[\u0600-\u06ff]/.test(text) && !/[A-Za-z٠-٩]/.test(text.replace(/\{\w+\}/g, "").replace(NAMES, ""));

describe("every phrase has complete Arabic", () => {
  test("phrases", () => {
    for (const [english, arabic] of Object.entries(AR)) {
      expect([english, names(arabic)]).toEqual([english, names(english)]);
      if (/[A-Za-z]{2}/.test(english.replace(/\{\w+\}/g, ""))) expect([english, isArabic(arabic)]).toEqual([english, true]);
    }
  });

  test("words that change with a number", () => {
    expect(Object.keys(AR_PLURALS).sort()).toEqual(Object.keys(EN_PLURALS).sort());
    for (const [key, forms] of Object.entries(AR_PLURALS)) {
      const needed = names(EN_PLURALS[key as keyof typeof EN_PLURALS].other).filter((name) => name !== "n");
      for (const [form, text] of Object.entries(forms)) {
        expect([key, form, names(text).filter((name) => name !== "n")]).toEqual([key, form, needed]);
        expect([key, form, isArabic(text), text.includes("{#}")]).toEqual([key, form, true, false]);
      }
    }
  });

  test("the words our first publications came with", () => {
    const folder = join(process.cwd(), "supabase/migrations");
    const file = readdirSync(folder).find((name) => name.endsWith("_stories.sql"))!;
    const sql = readFileSync(join(folder, file), "utf8");
    const rows = sql.slice(sql.indexOf("insert into public.publications")).split(";")[0];
    const lists = [...rows.matchAll(/'\{(.*?)\}'/g)].flatMap((match) => match[1].split(",").map((word) => word.replaceAll('"', "")));
    const audiences = [...rows.matchAll(/^ {3}'(.*)',$/gm)].map((match) => match[1]).filter((text) => text.endsWith("."));
    expect(audiences).toHaveLength(15);
    for (const text of [...lists, ...audiences]) expect([text, isArabic(AR_SEED[text] ?? "")]).toEqual([text, true]);
  });
});

/** Everything a visitor or client can see. The admin side is in English. */
function clientFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "admin" || entry.name === "api" ? [] : clientFiles(path);
    return /\.tsx?$/.test(path) ? [path] : [];
  });
}
const FILES = [
  ...clientFiles("src/app"),
  // Only admins see these two.
  ...clientFiles("src/components").filter((path) => !/image-field|empty-box/.test(path)),
  ...["auth-errors", "badges", "form", "guide", "limits", "money", "notifications", "planner", "rewards", "statement",
    "stories", "story-options", "transactions", "email/content", "sila/answer", "sila/actions", "sila/questions"].map((name) => `src/lib/${name}.ts`),
];
/** Names, the receipt itself, and what Stripe shows. */
const ENGLISH_ON_PURPOSE: Record<string, RegExp> = {
  "src/app/layout.tsx": /^Coverage IQ Wallet$/,
  "src/components/language-switch.tsx": /^English$/,
  // Clients always get their own words here, see where ReviewForm is used.
  "src/components/review-form.tsx": /^Check before saving$/,
  "src/app/(app)/receipts/[id]/page.tsx": /^(Receipt|Test payment|Receipt number|Date|Company|Credit|Bonus credit \(free\)|VAT|Total paid|Included: )$/,
  "src/app/(app)/topup/actions.ts": /^(Wallet credit| \(plus | bonus\)|VAT|Unexpected Stripe session)$/,
};
const TEXT_ATTRIBUTES = /^(label|title|text|aria-label|alt|placeholder|hint|submitLabel|pendingLabel)$/;
const isWords = (text: string) => /[A-Za-z]{2}/.test(text) && text.trim() !== "Coverage IQ Wallet";
const looksLikeText = (text: string) => /^[A-Z][a-z']+( |$|[.!?])/.test(text) || /[a-z]{2,} [a-z]{2,}.*[.!?]$/.test(text);

/** Text that would be shown in English on an Arabic page. */
function untranslated(path: string, source: string): string[] {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const allowed = ENGLISH_ON_PURPOSE[path];
  const report = (text: string) => {
    if (!allowed?.test(text.trim()) && !allowed?.test(text)) found.push(`${path}: ${text.trim().replace(/\s+/g, " ")}`);
  };
  /** Is it given to t(), or not for people at all? */
  const isHandled = (node: ts.Node): boolean => {
    for (let at = node.parent; at; at = at.parent) {
      if (ts.isCallExpression(at) && /^(t|t\.rich|t\.n|pageTitle|console\.\w+|supabase[^]*|[^]*\.(select|from|rpc|startsWith|find|get|getAttribute))$/.test(at.expression.getText(file))) return true;
      if (ts.isNewExpression(at) || ts.isImportDeclaration(at) || ts.isTypeNode(at)) return true;
      if (ts.isJsxAttribute(at)) return !TEXT_ATTRIBUTES.test(at.name.getText(file));
    }
    return false;
  };
  const visit = (node: ts.Node, isShown: boolean) => {
    // Constants named ADMIN_... are only for the admin side.
    if (ts.isVariableDeclaration(node) && node.name.getText(file).startsWith("ADMIN_")) return;
    if (ts.isJsxText(node) && isWords(node.text)) report(node.text);
    if (ts.isJsxExpression(node)) isShown = true;
    if (ts.isJsxAttribute(node) && TEXT_ATTRIBUTES.test(node.name.getText(file)) && node.initializer && ts.isStringLiteral(node.initializer))
      report(node.initializer.text);
    if (ts.isStringLiteral(node) && !ts.isJsxAttribute(node.parent) && !isHandled(node)) {
      // A constant with a known phrase is typed as Phrase. Straight into the page, it is a mistake.
      const isKnown = Object.hasOwn(AR, node.text);
      if (looksLikeText(node.text) && (!isKnown || isShown)) report(node.text);
    }
    if (ts.isTemplateExpression(node) && !isHandled(node))
      for (const piece of [node.head, ...node.templateSpans.map((span) => span.literal)])
        if (/(^|\s)[A-Za-z']{2,}[ .,:]/.test(piece.text) && !/[-:/=]\S|[<{]/.test(piece.text)) report(piece.text);
    ts.forEachChild(node, (child) => visit(child, isShown));
  };
  visit(file, false);
  return found;
}

describe("no page shows a text without Arabic", () => {
  test("the search finds forgotten texts", () => {
    const page = (inside: string) => untranslated("x.tsx", `export function X() { const t = useT(); return ${inside}; }`);
    expect(page("<p>Hello there</p>")).toHaveLength(1);
    expect(page('<p aria-label="Your list">{t("Total")}</p>')).toHaveLength(1);
    expect(page('<p>{isOpen ? "Total" : t("Total")}</p>')).toHaveLength(1);
    expect(page("<p>{`You have ${count} stories`}</p>")).toHaveLength(1);
    expect(page('<p className="flex min-w-0">{t("Total")}</p>')).toEqual([]);
    expect(untranslated("x.ts", 'const problem = "Please try something else.";')).toHaveLength(1);
  });

  test("all visitor and client files", () => {
    expect(FILES.length).toBeGreaterThan(60);
    expect(FILES.flatMap((path) => untranslated(path, readFileSync(path, "utf8")))).toEqual([]);
  });

  test("no phrase is left over", () => {
    const everything = [...clientFiles("src/app"), ...clientFiles("src/components"), ...clientFiles("src/lib")]
      .filter((path) => !path.endsWith("i18n/ar.ts"))
      .flatMap((path) => {
        const texts: string[] = [];
        const visit = (node: ts.Node) => {
          if (ts.isStringLiteralLike(node)) texts.push(node.text);
          ts.forEachChild(node, visit);
        };
        visit(ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
        return texts;
      });
    const used = new Set(everything);
    expect(Object.keys(AR).filter((phrase) => !used.has(phrase))).toEqual([]);
  });
});

describe("Arabic numbers, amounts and dates", () => {
  test("amounts have Western digits, and a minus in front of the number", () => {
    expect(ARABIC.aed(aed(4_500))).toBe("4,500 درهم");
    expect(ARABIC.aed(aed(1_234_567) + 5)).toBe("1,234,567.05 درهم");
    expect(ARABIC.signedAed(-aed(500))).toBe("\u2066\u200e-500\u2069 درهم");
    expect(ARABIC.signedAed(0, aed(5))).toBe("5 درهم");
    expect(EN.signedAed(-aed(500))).toBe("- 500 AED");
  });

  test("dates are Gregorian, in Dubai time", () => {
    expect(ARABIC.date("2026-12-23T21:00:00Z")).toBe("24 ديسمبر 2026");
    expect(ARABIC.dateTime("2026-12-23T21:05:00Z")).toBe("24 ديسمبر 2026، 01:05");
    expect(ARABIC.month("2027-01")).toBe("يناير 2027");
  });

  test("every plural form", () => {
    const days = (count: number) => plainText(ARABIC.n("about_days", count));
    expect([1, 2, 3, 10, 11, 99, 100, 103, 111].map(days)).toEqual([
      "نحو يوم واحد", "نحو يومين", "نحو 3 أيام", "نحو 10 أيام", "نحو 11 يومًا", "نحو 99 يومًا", "نحو 100 يوم", "نحو 103 أيام", "نحو 111 يومًا",
    ]);
    expect(ARABIC.n("digital_stories", 0)).toBe("خبر في وسائل رقمية");
  });

  test("digits typed on an Arabic keyboard", () => {
    expect(westernDigits("١٥٬٠٠٠٫٥")).toBe("15,000.5");
    expect(westernDigits("15,000")).toBe("15,000");
  });
});

test("names inside an Arabic sentence keep their own direction, and are read aloud without marks", () => {
  const text = ARABIC("Price, {outlet}", { outlet: "What's On" });
  expect(text).toBe("السعر، \u2068What's On\u2069");
  expect(plainText(text)).toBe("السعر، What's On");
});

test("sentences the database made are shown in Arabic, and what people typed stays", () => {
  const say = (text: string) => plainText(madeText(text, ARABIC));
  expect(say("Spend another 2,900 AED to unlock a free feature placement and priority pitching."))
    .toBe("أنفق 2,900 درهم أخرى لتحصل على خبر مجاني وأولوية في العرض على وسائل الإعلام.");
  expect(say("Spend another 10.50 AED to unlock the Silver tier.")).toBe("أنفق 10.50 درهم أخرى لتحصل على المستوى الفضي.");
  expect(say("You're close to Gold")).toBe("اقتربت من المستوى الذهبي");
  expect(say("2,000 AED expires soon, starting on 14 Mar 2027. Use it before then to keep it.")).toContain("2,000 درهم قريبًا، بدءًا من 14 مارس 2027");
  expect(say("Use code EID10 before 29 Feb, 18:00 to get 8.5% off a story.")).toContain("الرمز EID10 قبل 29 فبراير، 18:00");
  expect(say("Argaam: Our (big) news (5% discount for several stories: 350 AED off)")).toBe("Argaam: Our (big) news (خصم 5% لطلب عدة أخبار: 350 درهم)");
  expect(say("Argaam: News (10% discount with code EID10: 400 AED off)")).toBe("Argaam: News (خصم 10% بالرمز EID10: 400 درهم)");
  expect(say("Receipt CIQ-000012: 10,500 AED to the card with VAT, 800 AED unused bonus removed")).toBe("الإيصال CIQ-000012: 10,500 درهم إلى البطاقة مع الضريبة، وأُزيل 800 درهم من الرصيد الإضافي غير المستخدم");
  for (const typed of ["Hurry up, only 500 AED left!", "Launch", "عرض خاص"]) expect(say(typed)).toBe(typed);
  expect(madeText("Your balance is low", EN)).toBe("Your balance is low");
});

test("Sila's tips in Arabic have no English left", () => {
  const story = (status: string, ended_by: string | null = null) => ({ status, ended_by, next_choice: null }) as GuideData["stories"][number];
  const data = (change: Partial<GuideData>): GuideData => ({
    name: "Noor", companyName: "Noor Skin", hasToppedUp: true,
    wallet: { ready_fils: aed(5_000), held_fils: aed(100), expiring_fils: 0, next_expiry: null },
    rules: { ...RULES, expiry_warning_days: 30 }, discounts: [0, 0, 500, 500, 500], rewards: [],
    prices: [aed(2_000), aed(5_000)], stories: [], unread: 3, ...change,
  });
  const given = [
    data({}),
    data({ hasToppedUp: false, unread: 0, prices: [] }),
    data({ discounts: [500, 500, 500, 500, 500], stories: [story("draft"), story("draft")] }),
    data({ stories: [story("cancelled", "outlet")] }),
    data({ stories: [story("live"), story("secured")], wallet: { ready_fils: 0, held_fils: 0, expiring_fils: aed(5), next_expiry: "2027-01-01T00:00:00Z" } }),
  ];
  for (const page of ["home", "publications", "compare", "planner", "stories", "story", "new_story", "rewards", "topup", "transactions", "statement", "receipt", "notifications", "account"] as const)
    for (const item of given) expect([page, isArabic(guideTip(page, item, ARABIC))]).toEqual([page, true]);
});

test("an Arabic email reads from the right, and the client's own words stay", () => {
  const email = {
    id: 1, to_email: "a@b.c", to_name: "A", type: "story", kind: "live", amount_fils: aed(4_500), reason: "Agreed by phone",
    story: { id: "s1", title: "Big news", publication_name: "Argaam", price_fils: aed(5_000), charge_fils: aed(4_500), discount_fils: aed(500),
      discount_bps: 1_000, discount_reason: "promo", promo_code: "EID10", free_feature_tier: null, live_url: "https://ab.com/x" },
  } as unknown as QueuedEmail;
  const { subject, html, text } = renderEmail(email, "https://app.test", ARABIC);
  expect(subject).toBe("نُشر خبرك في Argaam، وخُصم 4,500 درهم");
  expect(html).toContain('<html lang="ar" dir="rtl">');
  expect(html).toMatch(/<td align="left"[^>]*>[^<]*4,500 درهم/);
  expect(plainText(text)).toContain("الخصم (10%، الرمز EID10): -500 درهم");
  expect(text).toContain("Big news");
  expect(text + html).not.toMatch(/[\u2066-\u2069]/);
  const nudge = { id: 1, type: "nudge", nudge: { kind: "low_balance", title: "Your balance is low", body: "You have 1,000 AED ready to spend. Top up to keep your stories moving." } } as unknown as QueuedEmail;
  expect(emailContent(nudge, "", ARABIC)).toMatchObject({ title: "رصيدك منخفض", button: { label: "شحن الرصيد" } });
});
