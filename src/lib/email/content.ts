import type { Phrase, T } from "../i18n";
import { madeText } from "../i18n/made";
import { includedText, receiptName } from "../money";
import { discountLabel, notificationText, type Story } from "../stories";
import type { Database, NotificationKind } from "../supabase/types";

type Topup = Database["public"]["Tables"]["topups"]["Row"];

/** What claim_email hands out. */
export type QueuedEmail = { id: number; to_email: string; to_name: string } & (
  | { type: "receipt"; topup: Topup }
  | { type: "nudge"; nudge: { kind: string; title: string; body: string } }
  | {
      type: "story";
      kind: Exclude<NotificationKind, "nudge">;
      amount_fils: number | null;
      story: Story;
      reason: string | null;
    }
);

type Content = {
  subject: string;
  title: string;
  text: string;
  rows: [label: string, value: string][];
  button: { label: string; href: string };
  footer: string;
};

const ALWAYS_SENT: Phrase = "Receipts and refunds are always sent.";
const CAN_CHOOSE: Phrase = "You can choose which emails you get on your account page.";

const NUDGE_BUTTONS: Record<string, [label: Phrase, path: string]> = {
  tier_close: ["See your rewards", "/rewards"],
  offer_ending: ["Request a story", "/stories/new"],
  low_balance: ["Top up", "/topup"],
};

/** The words of an email. `appUrl` has no slash at the end. */
export function emailContent(email: QueuedEmail, appUrl: string, t: T): Content {
  if (email.type === "receipt") {
    const { topup } = email;
    const included = includedText(topup.press_releases, topup.bios, t);
    const name = receiptName(topup.receipt_number ?? 0);
    const added = t("{amount} was added to your balance.", { amount: t.aed(topup.credit_fils + topup.bonus_fils) });
    return {
      subject: t("Your receipt {name}, {amount}", { name, amount: t.aed(topup.total_fils) }),
      title: t("Thank you for your top-up"),
      text: topup.is_test ? `${added} ${t("This was a test payment. No real money was taken.")}` : added,
      rows: [
        [t("Receipt"), name],
        [t("Date"), t.date(topup.paid_at ?? topup.created_at)],
        [t("Credit"), t.aed(topup.credit_fils)],
        ...row(t("Bonus"), topup.bonus_fils > 0 && t.aed(topup.bonus_fils)),
        [t("VAT"), t.aed(topup.vat_fils)],
        [t("Total paid"), t.aed(topup.total_fils)],
        ...row(t("Included"), included),
      ],
      button: { label: t("See your receipt"), href: `${appUrl}/receipts/${topup.id}` },
      footer: t(ALWAYS_SENT),
    };
  }

  if (email.type === "nudge") {
    const { kind, title, body } = email.nudge;
    const [label, path] = NUDGE_BUTTONS[kind] ?? ["See publications", "/publications"];
    return {
      subject: madeText(title, t),
      title: madeText(title, t),
      text: madeText(body, t),
      rows: [],
      button: { label: t(label), href: appUrl + path },
      footer: t(CAN_CHOOSE),
    };
  }

  const { kind, story, amount_fils: amount, reason } = email;
  const outlet = story.publication_name ?? t("the publication");
  const isFree = story.free_feature_tier !== null;
  const { title, text } = notificationText(kind, outlet, amount, isFree, t);
  const isLive = kind === "live" || kind === "logged_live";
  const isMoney = ["story_refunded", "refund_declined", "refund_paid", "refund_failed"].includes(kind);
  const showsPrice = isLive || kind === "requested" || kind === "logged_hold";
  const liveSubject = () =>
    isFree
      ? t("Your story is live in {outlet}, free feature", { outlet })
      : t("Your story is live in {outlet}, {amount} deducted", { outlet, amount: t.aed(amount ?? 0) });

  return {
    subject: isLive ? liveSubject() : t("{title}: {story}", { title, story: story.title }),
    title,
    text,
    rows: [
      [t("Story"), story.title],
      [t("Publication"), outlet],
      ...(showsPrice
        ? ([
            [t("Price"), t.aed(story.price_fils ?? 0)],
            ...row(discountLabel(story, t), story.discount_fils && t.signedAed(-story.discount_fils)),
            [isLive ? t("Charged") : t("On hold"), t.aed(story.charge_fils ?? 0)],
          ] as [string, string][])
        : []),
      ...row(t("Reason"), reason),
    ],
    button:
      isLive && story.live_url
        ? { label: t("Read your story"), href: story.live_url }
        : { label: t("See your story"), href: `${appUrl}/stories/${story.id}` },
    footer: t(isMoney ? ALWAYS_SENT : CAN_CHOOSE),
  };
}

function row(label: string, value: string | false | 0 | null): [string, string][] {
  return value ? [[label, value]] : [];
}

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** The finished email. Tables and inline styles, because mail apps need them. */
export function renderEmail(email: QueuedEmail, appUrl: string, t: T) {
  const content = emailContent(email, appUrl, t);
  const { title, text, rows, button, footer } = content;
  const account = `${appUrl}/account`;
  const isAr = t.lang === "ar";
  const font = isAr ? "font-family:Tahoma,Arial,sans-serif;" : "font-family:Manrope,Arial,Helvetica,sans-serif;";
  const headingFont = isAr ? "Tahoma,Arial,sans-serif" : "Archivo,Arial,Helvetica,sans-serif";
  // Many mail apps drop dir from <html>, so every table has its own.
  const dir = isAr ? ' dir="rtl"' : "";
  const [start, end] = isAr ? ["right", "left"] : ["left", "right"];
  const cellPadding = isAr ? "12px 0 12px 12px" : "12px 12px 12px 0";

  const html = `<!DOCTYPE html>
<html lang="${t.lang}"${dir}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escape(title)}</title>
</head>
<body style="margin:0;padding:0;background:#FAF9F7;">
<table role="presentation"${dir} width="100%" cellpadding="0" cellspacing="0" style="background:#FAF9F7;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation"${dir} width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border:1px solid #DCD8D1;background:#FFFFFF;">
<tr><td style="background:#0B0A09;padding:20px 24px;color:#FAF9F7;font-family:Archivo,Arial,Helvetica,sans-serif;font-size:18px;font-weight:600;">Coverage IQ Wallet</td></tr>
<tr><td${isAr ? ` align="${start}"` : ""} style="padding:32px 24px;color:#141312;${font}font-size:16px;line-height:1.5;">
<h1 style="margin:0 0 16px;font-family:${headingFont};font-size:26px;line-height:${isAr ? 1.4 : 1.2};font-weight:600;">${escape(title)}</h1>
<p style="margin:0 0 24px;overflow-wrap:anywhere;">${escape(text)}</p>
${
  rows.length
    ? `<table role="presentation"${dir} width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border-top:1px solid #DCD8D1;">
${rows
  .map(
    ([label, value]) =>
      `<tr><td style="padding:${cellPadding};border-bottom:1px solid #DCD8D1;color:#625D56;${font}font-size:15px;vertical-align:top;">${escape(label)}</td><td align="${end}" style="padding:12px 0;border-bottom:1px solid #DCD8D1;color:#141312;${font}font-size:15px;font-weight:600;vertical-align:top;overflow-wrap:anywhere;">${escape(value)}</td></tr>`,
  )
  .join("\n")}
</table>`
    : ""
}
<table role="presentation"${dir} cellpadding="0" cellspacing="0"><tr><td style="background:#B5532A;"><a href="${escape(button.href)}" style="display:block;padding:14px 24px;color:#FFFFFF;${font}font-size:16px;font-weight:600;text-decoration:none;">${escape(button.label)}</a></td></tr></table>
</td></tr>
<tr><td style="padding:20px 24px;border-top:1px solid #DCD8D1;color:#625D56;${font}font-size:13px;line-height:1.5;">${escape(t("Your credit stays yours until your story is live."))}<br>${escape(footer)} <a href="${escape(account)}" style="color:#625D56;">${escape(t("Your account"))}</a></td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const plain = [
    title,
    text,
    rows.map(([label, value]) => `${label}: ${value}`).join("\n"),
    `${button.label}: ${button.href}`,
    `${footer} ${account}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  // Some mail apps show the invisible marks around names as boxes.
  const clean = (value: string) => value.replace(/[\u2066-\u2069]/g, "");
  // One line, whatever the client typed as a title.
  return { subject: clean(content.subject).replace(/\s+/g, " "), html: clean(html), text: clean(plain) };
}
