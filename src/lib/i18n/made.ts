import { REWARD_TIERS } from "../rewards";
import { isolate, type T } from "./index";

const AMOUNT = "([\\d,]+(?:\\.\\d\\d)? AED)";
const DAY = "(\\d{1,2} [A-Z][a-z]{2} \\d{4})";
const DAY_TIME = "(\\d{1,2} [A-Z][a-z]{2}), (\\d\\d:\\d\\d)";
const PERCENT = "([\\d.]+%)";

const amount = (text: string, t: T) => t.aed(Math.round(Number(text.replace(/[^\d.]/g, "")) * 100));
const day = (text: string, t: T) => t.date(new Date(`${text} 12:00 UTC`).toISOString());
/** "14 Mar" has no year, so any leap year will do. */
const shortDay = (text: string, t: T) => day(`${text} 2028`, t).replace(/ 2028$/, "");
const tier = (text: string, t: T) => {
  const name = Object.values(REWARD_TIERS).find((item) => item === text);
  return name ? t(name) : text;
};

/** "a free feature placement and priority pitching" */
function perk(text: string, t: T): string | null {
  const parts = text.split(" and ").map((part) => {
    if (part === "a free feature placement") return t.n("free_placements", 1);
    const many = /^(\d+) free feature placements$/.exec(part);
    if (many) return t.n("free_placements", Number(many[1]));
    if (part === "priority pitching") return t("priority pitching");
    const whole = /^the (\w+) tier$/.exec(part);
    return whole ? t("the {tier} tier", { tier: tier(whole[1], t) }) : null;
  });
  if (parts.some((part) => part === null)) return null;
  return parts.length === 2 ? t("{first} and {second}", { first: parts[0]!, second: parts[1]! }) : parts[0];
}

/**
 * Sentences that the database writes itself: the reminders we started with, and
 * the descriptions in the transaction history. The history can't be changed, so
 * they are read and said again in Arabic when they are shown.
 */
const SENTENCES: [pattern: string, say: (found: string[], t: T) => string | null][] = [
  ["You're close to (Silver|Gold|Platinum)", ([name], t) => t("You're close to {tier}", { tier: tier(name, t) })],
  [
    `Spend another ${AMOUNT} to unlock (.+)\\.`,
    ([aed, unlocks], t) => {
      const what = perk(unlocks, t);
      return what && t("Spend another {amount} to unlock {perk}.", { amount: amount(aed, t), perk: what });
    },
  ],
  ["Your balance is low", (_, t) => t("Your balance is low")],
  [
    `You have ${AMOUNT} ready to spend\\. Top up to keep your stories moving\\.`,
    ([aed], t) => t("You have {amount} ready to spend. Top up to keep your stories moving.", { amount: amount(aed, t) }),
  ],
  ["Some of your credit expires soon", (_, t) => t("Some of your credit expires soon")],
  [
    `${AMOUNT} expires soon, starting on ${DAY}\\. Use it before then to keep it\\.`,
    ([aed, date], t) =>
      t("{amount} expires soon, starting on {date}. Use it before then to keep it.", {
        amount: amount(aed, t),
        date: day(date, t),
      }),
  ],
  [`${PERCENT} off ends soon`, ([percent], t) => t("{percent} off ends soon", { percent })],
  [
    `Use code (\\S+) before ${DAY_TIME} to get ${PERCENT} off a story\\.`,
    ([code, date, time, percent], t) =>
      t("Use code {code} before {date} to get {percent} off a story.", {
        code,
        percent,
        date: t.list([shortDay(date, t), time]),
      }),
  ],
  ["Thank you for inviting a new client", (_, t) => t("Thank you for inviting a new client")],
  ["Welcome credit from your invite", (_, t) => t("Welcome credit from your invite")],
  ["This invite no longer counts", (_, t) => t("This invite no longer counts")],
  [
    `Receipt (CIQ-\\d+): ${AMOUNT} to the card with VAT(?:, ${AMOUNT} unused bonus removed)?`,
    ([name, paid, bonus], t) =>
      bonus
        ? t("Receipt {name}: {amount} to the card with VAT, {bonus} unused bonus removed", {
            name,
            amount: amount(paid, t),
            bonus: amount(bonus, t),
          })
        : t("Receipt {name}: {amount} to the card with VAT", { name, amount: amount(paid, t) }),
  ],
  // The name and title in front were typed by people, so they stay.
  [
    `(.+) \\(${PERCENT} discount for several stories: ${AMOUNT} off\\)`,
    ([story, percent, aed], t) =>
      t("{story} ({percent} discount for several stories: {amount} off)", { story, percent, amount: amount(aed, t) }),
  ],
  [
    `(.+) \\(${PERCENT} discount with code (\\S+): ${AMOUNT} off\\)`,
    ([story, percent, code, aed], t) =>
      t("{story} ({percent} discount with code {code}: {amount} off)", {
        story,
        percent,
        code,
        amount: amount(aed, t),
      }),
  ],
];

/** Anything the database didn't write itself, like a reminder staff changed, stays as it is. */
export function madeText(text: string, t: T): string {
  if (t.lang === "en") return text;
  for (const [pattern, say] of SENTENCES) {
    const found = new RegExp(`^${pattern}$`, "s").exec(text);
    const said = found && say(found.slice(1), t);
    if (said) return said;
  }
  return isolate(text);
}
