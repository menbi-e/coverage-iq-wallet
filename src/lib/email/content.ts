import { formatDate } from "../dates";
import { formatAed, includedText, receiptName } from "../money";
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

const ALWAYS_SENT = "Receipts and refunds are always sent.";
const CAN_CHOOSE = "You can choose which emails you get on your account page.";

/** The words of an email. `appUrl` has no slash at the end. */
export function emailContent(email: QueuedEmail, appUrl: string): Content {
  if (email.type === "receipt") {
    const { topup } = email;
    const included = includedText(topup.press_releases, topup.bios);
    const name = receiptName(topup.receipt_number ?? 0);
    return {
      subject: `Your receipt ${name}, ${formatAed(topup.total_fils)}`,
      title: "Thank you for your top-up",
      text: `${formatAed(topup.credit_fils + topup.bonus_fils)} was added to your balance.${
        topup.is_test ? " This was a test payment. No real money was taken." : ""
      }`,
      rows: [
        ["Receipt", name],
        ["Date", formatDate(topup.paid_at ?? topup.created_at)],
        ["Credit", formatAed(topup.credit_fils)],
        ...row("Bonus", topup.bonus_fils > 0 && formatAed(topup.bonus_fils)),
        ["VAT", formatAed(topup.vat_fils)],
        ["Total paid", formatAed(topup.total_fils)],
        ...row("Included", included),
      ],
      button: { label: "See your receipt", href: `${appUrl}/receipts/${topup.id}` },
      footer: ALWAYS_SENT,
    };
  }

  if (email.type === "nudge") {
    const { kind, title, body } = email.nudge;
    const [label, path] =
      kind === "tier_close"
        ? ["See your rewards", "/rewards"]
        : kind === "offer_ending"
          ? ["Request a story", "/stories/new"]
          : kind === "low_balance"
            ? ["Top up", "/topup"]
            : ["See publications", "/publications"];
    return {
      subject: title,
      title,
      text: body,
      rows: [],
      button: { label, href: appUrl + path },
      footer: CAN_CHOOSE,
    };
  }

  const { kind, story, amount_fils: amount, reason } = email;
  const outlet = story.publication_name ?? "the publication";
  const isFree = story.free_feature_tier !== null;
  const { title, text } = notificationText(kind, outlet, amount, isFree);
  const isLive = kind === "live" || kind === "logged_live";
  const isMoney = ["story_refunded", "refund_declined", "refund_paid", "refund_failed"].includes(kind);
  const showsPrice = isLive || kind === "requested" || kind === "logged_hold";

  return {
    subject: isLive
      ? `Your story is live in ${outlet}, ${isFree ? "free feature" : `${formatAed(amount ?? 0)} deducted`}`
      : `${title}: ${story.title}`,
    title,
    text,
    rows: [
      ["Story", story.title],
      ["Publication", outlet],
      ...(showsPrice
        ? ([
            ["Price", formatAed(story.price_fils ?? 0)],
            ...row(discountLabel(story), story.discount_fils && `- ${formatAed(story.discount_fils)}`),
            [isLive ? "Deducted" : "On hold", formatAed(story.charge_fils ?? 0)],
          ] as [string, string][])
        : []),
      ...row("Reason", reason),
    ],
    button:
      isLive && story.live_url
        ? { label: "Read your story", href: story.live_url }
        : { label: "See your story", href: `${appUrl}/stories/${story.id}` },
    footer: isMoney ? ALWAYS_SENT : CAN_CHOOSE,
  };
}

function row(label: string, value: string | false | 0 | null): [string, string][] {
  return value ? [[label, value]] : [];
}

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** The finished email. Tables and inline styles, because mail apps need them. */
export function renderEmail(email: QueuedEmail, appUrl: string) {
  const content = emailContent(email, appUrl);
  const { title, text, rows, button, footer } = content;
  const account = `${appUrl}/account`;
  const font = "font-family:Manrope,Arial,Helvetica,sans-serif;";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escape(title)}</title>
</head>
<body style="margin:0;padding:0;background:#FAF9F7;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAF9F7;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border:1px solid #DCD8D1;background:#FFFFFF;">
<tr><td style="background:#0B0A09;padding:20px 24px;color:#FAF9F7;font-family:Archivo,Arial,Helvetica,sans-serif;font-size:18px;font-weight:600;">Coverage IQ Wallet</td></tr>
<tr><td style="padding:32px 24px;color:#141312;${font}font-size:16px;line-height:1.5;">
<h1 style="margin:0 0 16px;font-family:Archivo,Arial,Helvetica,sans-serif;font-size:26px;line-height:1.2;font-weight:600;">${escape(title)}</h1>
<p style="margin:0 0 24px;overflow-wrap:anywhere;">${escape(text)}</p>
${
  rows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border-top:1px solid #DCD8D1;">
${rows
  .map(
    ([label, value]) =>
      `<tr><td style="padding:12px 12px 12px 0;border-bottom:1px solid #DCD8D1;color:#625D56;${font}font-size:15px;vertical-align:top;">${escape(label)}</td><td align="right" style="padding:12px 0;border-bottom:1px solid #DCD8D1;color:#141312;${font}font-size:15px;font-weight:600;vertical-align:top;overflow-wrap:anywhere;">${escape(value)}</td></tr>`,
  )
  .join("\n")}
</table>`
    : ""
}
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#B5532A;"><a href="${escape(button.href)}" style="display:block;padding:14px 24px;color:#FFFFFF;${font}font-size:16px;font-weight:600;text-decoration:none;">${escape(button.label)}</a></td></tr></table>
</td></tr>
<tr><td style="padding:20px 24px;border-top:1px solid #DCD8D1;color:#625D56;${font}font-size:13px;line-height:1.5;">Your credit stays yours until your story is live.<br>${escape(footer)} <a href="${escape(account)}" style="color:#625D56;">Your account</a></td></tr>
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

  // One line, whatever the client typed as a title.
  return { subject: content.subject.replace(/\s+/g, " "), html, text: plain };
}
