import { afterAll, expect, test } from "vitest";
import { ARABIC } from "@/lib/i18n/arabic";
import { plainText } from "@/lib/i18n";
import { madeText } from "@/lib/i18n/made";
import { aed } from "../rules";
import { newPerson, placeStory, pool, rows, topUp } from "./helpers";

afterAll(() => pool.end());
const say = (text: string) => plainText(madeText(text, ARABIC));

test("everything the first publications came with has an Arabic version", async () => {
  const words = await rows<{ word: string }>(
    `select distinct unnest(sectors || markets || languages || audience) as word from public.publications where created_at = (select min(created_at) from public.publications)`,
  );
  expect(words.length).toBeGreaterThan(20);
  expect(words.filter(({ word }) => ARABIC.seed(word) === word)).toEqual([]);
});

test("the reminders we started with have an Arabic version", async () => {
  const filled: Record<string, string> = {
    amount: "1,200 AED", date: "14 Mar 2027", percent: "8.5%", code: "EID10", tier: "Gold",
    perk: "2 free feature placements and priority pitching",
  };
  const reminders = await rows<{ kind: string; title: string; body: string }>(
    "select kind, title, body from public.nudge_messages order by kind",
  );
  expect(reminders).toHaveLength(4);
  for (const { kind, title, body } of reminders) {
    const values = kind === "offer_ending" ? { ...filled, date: "14 Mar, 18:00" } : filled;
    for (const text of [title, body]) {
      const said = say(text.replace(/\{(\w+)\}/g, (_, name: string) => values[name]));
      expect([text, said.replaceAll("EID10", "")]).toEqual([text, expect.stringMatching(/^[^A-Za-z]*[\u0600-\u06ff][^A-Za-z]*$/)]);
    }
  }
});

test("discounts in the transaction history are in Arabic, and typed names stay", async () => {
  const [client, admin] = await Promise.all([newPerson(), newPerson("admin")]);
  await topUp(client, aed(50_000));
  for (let index = 0; index < 3; index++) await placeStory(client, admin, aed(4_000), "requested");
  const found = await rows<{ description: string }>(
    "select description from public.transactions where company_id = $1 and type = 'hold' order by id", [client.companyId],
  );
  const last = found.at(-1)!.description;
  expect(last).toMatch(/discount for several stories: 200 AED off\)$/);
  expect(say(last)).toMatch(/ \(خصم 5% لطلب عدة أخبار: 200 درهم\)$/);
  expect(say(found[0].description)).toBe(found[0].description);
});
