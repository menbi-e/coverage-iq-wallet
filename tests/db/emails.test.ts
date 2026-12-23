import { createServer, type Server, type Socket } from "node:net";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { runBackgroundWork } from "@/lib/email/send";
import { aed } from "../rules";
import { expectHistoryAddsUp, history, newPerson, parts, placeStory, pool, rows, topUp, type Person } from "./helpers";

/** A tiny stand-in for Gmail. It keeps what it gets and can be told to fail. */
type Failure = "login" | "recipient" | "message" | "cut_before" | "cut_after";
let server: Server;
let failFor: Record<string, Failure | undefined> = {};
let badLogin = false;
let inbox: { to: string; raw: string }[] = [];
const open = new Set<Socket>();

function talk(socket: Socket) {
  open.add(socket);
  socket.on("close", () => open.delete(socket)).on("error", () => {});
  let buffer = "";
  let to = "";
  let isData = false;
  const say = (text: string) => socket.write(`${text}\r\n`);
  say("220 test");
  socket.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    for (;;) {
      const end = buffer.indexOf(isData ? "\r\n.\r\n" : "\r\n");
      if (end < 0) return;
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + (isData ? 5 : 2));
      if (isData) {
        isData = false;
        if (failFor[to] === "message") say("451 Try again later");
        else {
          inbox.push({ to, raw: line });
          // It arrived, but we never hear about it.
          if (failFor[to] === "cut_after") socket.destroy();
          else say("250 OK");
        }
      } else if (/^EHLO/i.test(line)) say("250-test\r\n250 AUTH PLAIN");
      else if (/^AUTH/i.test(line)) say(badLogin ? "535 Bad username or password" : "235 OK");
      else if (/^RCPT/i.test(line)) {
        to = /<(.*)>/.exec(line)![1];
        if (failFor[to] === "cut_before") socket.destroy();
        else say(failFor[to] === "recipient" ? "550 No such person" : "250 OK");
      } else if (/^DATA/i.test(line)) {
        isData = true;
        say("354 Go");
      } else if (/^QUIT/i.test(line)) socket.end("221 Bye\r\n");
      else say("250 OK");
    }
  });
}

beforeAll(async () => {
  server = createServer(talk);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
});
beforeEach(async () => {
  Object.assign(process.env, { SMTP_USER: "agency@example.com", SMTP_APP_PASSWORD: "aaaa bbbb cccc dddd", EMAIL_FROM_NAME: "Coverage IQ" });
  [failFor, badLogin, inbox] = [{}, false, []];
  await rows("update public.job_state set emails_paused_until = null, emails_error = null");
});
afterEach(() => {
  for (const name of ["SMTP_USER", "SMTP_APP_PASSWORD", "EMAIL_FROM_NAME"]) delete process.env[name];
});
afterAll(async () => {
  open.forEach((socket) => socket.destroy());
  server.close();
  await pool.end();
});

const run = () => runBackgroundWork({ host: "127.0.0.1", port: (server.address() as AddressInfo).port, secure: false });
const address = (person: Person) => `${person.id}@example.com`;
const mails = (person: Person) => inbox.filter(({ to }) => to === address(person));
const queue = (person: Person) =>
  rows<{ status: string; attempts: number; category: string }>("select status, attempts, category from public.emails where user_id = $1 order by id", [person.id]);
const retryNow = (person: Person) => rows("update public.emails set next_try_at = now() where user_id = $1", [person.id]);
/** Subjects and texts are encoded for mail apps. */
const decode = (raw: string) =>
  raw
    .replace(/=\r\n/g, "")
    .replace(/((?:=[0-9A-F]{2})+)/g, (hex) => Buffer.from(hex.replaceAll("=", ""), "hex").toString("utf8"));
const subjects = (person: Person) =>
  mails(person).map(({ raw }) => /^Subject: (.*(?:\r\n[ \t].*)*)/m.exec(raw)![1].replace(/\r\n[ \t]/g, " "));

test("a top-up sends one receipt, a live story one email with the exact amount", async () => {
  const [client, admin] = await Promise.all([newPerson(), newPerson("admin")]);
  await topUp(client, aed(25_000));
  await placeStory(client, admin, aed(4_500), "live");
  // Many pages open at once must not send anything twice.
  await Promise.all([run(), run(), run()]);
  await run();
  const found = subjects(client);
  expect(found.filter((subject) => subject.startsWith("Your receipt CIQ-") || subject.startsWith("Your receipt"))).toHaveLength(1);
  expect(found.filter((subject) => /^Your story is live in .+, 4,500 AED deducted$/.test(subject))).toHaveLength(1);
  expect(new Set((await queue(client)).map(({ status }) => status))).toEqual(new Set(["sent"]));
  expect(found).toHaveLength((await queue(client)).length);
  const receipt = decode(mails(client).find(({ raw }) => raw.includes("Subject: Your receipt"))!.raw);
  for (const text of ["27,000 AED", "1,250 AED", "26,250 AED", "From: Coverage IQ <agency@example.com>"]) expect(receipt).toContain(text);
});

test("emails are in the language the client chose, and staff's stay in English", async () => {
  const [client, admin] = await Promise.all([newPerson(), newPerson("admin")]);
  await rows("update public.profiles set language = 'ar' where id = any($1)", [[client.id, admin.id]]);
  await topUp(client, aed(25_000));
  await placeStory(client, admin, aed(4_500), "live");
  await run();
  expect(mails(client)).toHaveLength((await queue(client)).length);
  const texts = mails(client).map(({ raw }) => decode(raw));
  expect(texts.length).toBeGreaterThan(1);
  for (const text of texts) expect(text).toContain('<html lang="ar" dir="rtl">');
  expect(texts.some((text) => text.includes("27,000 درهم"))).toBe(true);
  const languages = await rows<{ language: string }>(
    `select public.email_language(id) as language from public.emails where user_id = $1`, [client.id],
  );
  expect(new Set(languages.map(({ language }) => language))).toEqual(new Set(["ar"]));

  await rows("update public.profiles set role = 'admin' where id = $1", [client.id]);
  const [asAdmin] = await rows<{ language: string }>(
    `select public.email_language(id) as language from public.emails where user_id = $1 limit 1`, [client.id],
  );
  expect(asAdmin.language).not.toBe("ar");
});

test("a wrong password or no server changes nothing in the wallet, and the email goes out later", async () => {
  const client = await newPerson();
  badLogin = true;
  await topUp(client, aed(10_000));
  await run();
  expect((await parts(client)).length).toBe(1);
  expect((await history(client)).map(({ type }) => type)).toEqual(["topup"]);
  await expectHistoryAddsUp(client);
  expect(await queue(client)).toEqual([{ status: "queued", attempts: 0, category: "money" }]);
  expect((await rows("select emails_error, emails_paused_until > now() as paused from public.job_state"))[0])
    .toEqual({ emails_error: expect.stringContaining("535"), paused: true });

  // It waits a while before knocking again.
  badLogin = false;
  await run();
  expect(mails(client)).toEqual([]);
  await rows("update public.job_state set emails_paused_until = null");
  await run();
  expect(mails(client)).toHaveLength(1);
  expect((await rows("select emails_error from public.job_state"))[0]).toEqual({ emails_error: null });

  // Nothing listens on this port.
  await topUp(client, aed(1_000));
  await runBackgroundWork({ host: "127.0.0.1", port: 1, secure: false });
  expect(await history(client)).toHaveLength(2);
  expect((await queue(client))[1]).toMatchObject({ status: "queued", attempts: 0 });
});

test("refused emails are tried again later and don't stop the others", async () => {
  for (const failure of ["recipient", "message", "cut_before"] as const) {
    const [bad, good] = [await newPerson(), await newPerson()];
    failFor[address(bad)] = failure;
    await topUp(bad, aed(10_000));
    await topUp(good, aed(10_000));
    await run();
    await run();
    expect([failure, mails(bad).length, mails(good).length]).toEqual([failure, 0, 1]);
    expect(await queue(bad)).toEqual([{ status: "queued", attempts: 1, category: "money" }]);
    failFor = {};
    await run();
    expect(mails(bad)).toHaveLength(0);
    await retryNow(bad);
    await run();
    await run();
    expect(mails(bad)).toHaveLength(1);
  }
});

test("after six refusals it stops trying", async () => {
  const client = await newPerson();
  failFor[address(client)] = "recipient";
  await topUp(client, aed(10_000));
  for (let i = 0; i < 7; i++) {
    await retryNow(client);
    await run();
  }
  expect(await queue(client)).toEqual([{ status: "failed", attempts: 6, category: "money" }]);
});

test("an email that may have arrived is never sent again", async () => {
  const client = await newPerson();
  failFor[address(client)] = "cut_after";
  await topUp(client, aed(10_000));
  await run();
  failFor = {};
  await retryNow(client);
  await run();
  expect(mails(client)).toHaveLength(1);
  expect(await queue(client)).toEqual([{ status: "unknown", attempts: 1, category: "money" }]);
});

test("without the variables everything works and nothing is sent", async () => {
  delete process.env.SMTP_APP_PASSWORD;
  const client = await newPerson();
  await topUp(client, aed(10_000));
  await run();
  expect(mails(client)).toEqual([]);
  expect(await queue(client)).toEqual([{ status: "queued", attempts: 0, category: "money" }]);
});

test("a broken email queue can't stop a payment", async () => {
  const client = await newPerson();
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query("alter table public.emails add constraint broken check (false) not valid");
    const { rows: [topup] } = await db.query("select * from public.start_topup($1, 1000000, 1050000)", [client.id]);
    await db.query("select public.link_topup_checkout($1, 'cs_broken')", [topup.id]);
    const { rows: [result] } = await db.query("select public.add_topup($1, 'cs_broken', 'pi_broken', 1050000, 'aed') as added", [topup.id]);
    expect(result.added).toBe(true);
    expect((await db.query("select sum(original_fils) as fils from public.credit_parts where company_id = $1", [client.companyId])).rows[0].fils).toBe(aed(10_000));
    expect((await db.query("select count(*) as n from public.emails where user_id = $1", [client.id])).rows[0].n).toBe(0);
  } finally {
    await db.query("rollback");
    db.release();
  }
});

test("clients switch off what they don't want, but always get receipts and refunds", async () => {
  const [client, admin] = await Promise.all([newPerson(), newPerson("admin")]);
  await rows("update public.profiles set email_story_updates = false, email_reminders = false, email_offers = false where id = $1", [client.id]);
  await topUp(client, aed(10_000));
  const story = await placeStory(client, admin, aed(8_000), "live");
  await rows("select public.refund_story($1, gen_random_uuid(), $2, $3, $3, 'Wrong photo')", [admin.id, story, aed(8_000)]);
  await rows("update public.job_state set nudges_run_at = '-infinity'");
  await run();
  const found = subjects(client);
  expect(found).toHaveLength(2);
  expect(found[0]).toContain("receipt");
  expect(decode(mails(client)[1].raw)).toContain("Wrong photo");
});

test("a nudge that stopped being true before sending is not sent", async () => {
  const [client, other, admin] = await Promise.all([newPerson(), newPerson(), newPerson("admin")]);
  for (const person of [client, other]) {
    await topUp(person, aed(10_000));
    await placeStory(person, admin, aed(5_500), "requested");
  }
  await rows("update public.job_state set nudges_run_at = '-infinity'");
  await rows("select public.run_nudges()");
  await topUp(client, aed(10_000));
  await run();
  expect(subjects(client)).not.toContain("Your balance is low");
  expect(subjects(other)).toContain("Your balance is low");
  expect(mails(other).some(({ raw }) => decode(raw).includes("You have 4,500 AED ready to spend."))).toBe(true);
  expect((await queue(client)).filter(({ category }) => category === "reminder")).toEqual([{ status: "skipped", attempts: 0, category: "reminder" }]);
});
