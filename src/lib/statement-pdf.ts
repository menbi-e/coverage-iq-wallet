import "server-only";
import PDFDocument from "pdfkit";
import { formatDate, formatDateTime } from "./dates";
import { EN } from "./i18n";
import { formatAed } from "./money";
import { fontPath, writeText } from "./pdf-text";
import { notes, type Statement } from "./statement";

const LEFT = 48;
const RIGHT = 547;
const BOTTOM = 770;
const MUTED = "#625D56";
const COLUMNS = {
  date: { x: LEFT, width: 72 },
  text: { x: 128, width: 210 },
  amount: { x: 346, width: 96, align: "right" as const },
  total: { x: 451, width: 96, align: "right" as const },
};

/** The statement on A4 pages. The same numbers as on the page. */
export function statementPdf(
  statement: Statement & { month: string; isRunning: boolean },
  companyName: string,
): Promise<Buffer> {
  const title = `Statement, ${EN.month(statement.month)}`;
  const doc = new PDFDocument({
    size: "A4",
    margin: 0,
    bufferPages: true,
    font: fontPath(),
    info: { Title: title, Author: "Coverage IQ Wallet" },
  });
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const rule = (y: number) => doc.moveTo(LEFT, y).lineTo(RIGHT, y).lineWidth(0.5).strokeColor("#DCD8D1").stroke();

  doc.rect(0, 0, 595.28, 64).fill("#0B0A09");
  writeText(doc, "Coverage IQ Wallet", { x: LEFT, y: 24, width: 300, size: 13, weight: "heading", color: "#FAF9F7" });

  let y = 92;
  const full = { x: LEFT, width: RIGHT - LEFT };
  y += writeText(doc, title, { ...full, y, size: 22, weight: "heading" }) + 4;
  y += writeText(doc, companyName, { ...full, y, size: 12, weight: "bold" }) + 2;
  y += writeText(
    doc,
    `${statement.isRunning ? "This month isn't over yet. " : ""}Made on ${formatDateTime(new Date().toISOString())}, Dubai time.`,
    { ...full, y, color: MUTED },
  );
  y += 16;

  const row = (label: string, value: string, strong = false) => {
    rule(y);
    const style = { size: strong ? 12 : 10, weight: strong ? ("heading" as const) : ("regular" as const) };
    writeText(doc, value, { x: 347, width: 200, y: y + 6, align: "right", ...style });
    y += writeText(doc, label, { x: LEFT, width: 280, y: y + 6, ...style }) + 12;
  };
  row("Opening balance", formatAed(statement.opening), true);
  for (const [label, fils] of statement.changes) row(label, EN.signedAed(fils));
  row(statement.isRunning ? "Balance now" : "Closing balance", formatAed(statement.closing), true);
  rule(y);
  y += 10;
  y += writeText(doc, notes(statement, EN).join(" "), { ...full, y, color: MUTED });

  y += 24;
  y += writeText(doc, "Transactions", { ...full, y, size: 15, weight: "heading" }) + 8;
  const headings = () => {
    const style = { y, weight: "bold" as const, size: 9 };
    writeText(doc, "Date", { ...COLUMNS.date, ...style });
    writeText(doc, "What", { ...COLUMNS.text, ...style });
    writeText(doc, "Amount", { ...COLUMNS.amount, ...style });
    y += writeText(doc, "Total after", { ...COLUMNS.total, ...style }) + 6;
  };
  if (statement.entries.length) headings();
  else writeText(doc, "No transactions in this month.", { ...full, y, color: MUTED });

  for (const entry of statement.entries) {
    const texts: [string, "bold" | "regular", string][] = [[entry.label, "bold", "#141312"]];
    if (entry.description) texts.push([entry.description, "regular", "#141312"]);
    if (entry.reason) texts.push([`Reason: ${entry.reason}`, "regular", MUTED]);
    const height = texts.reduce(
      (sum, [text, weight]) => sum + writeText(doc, text, { ...COLUMNS.text, y: 0, weight, draw: false }),
      0,
    );
    if (y + height + 14 > BOTTOM) {
      doc.addPage();
      y = 48;
      headings();
    }
    rule(y);
    y += 7;
    writeText(doc, formatDate(entry.date), { ...COLUMNS.date, y });
    writeText(doc, EN.signedAed(entry.change, entry.size), { ...COLUMNS.amount, y });
    writeText(doc, formatAed(entry.total), { ...COLUMNS.total, y });
    for (const [text, weight, color] of texts) y += writeText(doc, text, { ...COLUMNS.text, y, weight, color });
    y += 7;
  }

  const { count } = doc.bufferedPageRange();
  for (let page = 0; page < count; page++) {
    doc.switchToPage(page);
    writeText(doc, "Your credit stays yours until your story is live.", { x: LEFT, y: 800, width: 350, size: 8, color: MUTED });
    writeText(doc, `Page ${page + 1} of ${count}`, { x: 447, y: 800, width: 100, size: 8, color: MUTED, align: "right" });
  }
  doc.end();
  return finished;
}
