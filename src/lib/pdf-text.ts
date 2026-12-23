import "server-only";
import path from "node:path";
import bidiFactory from "bidi-js";
import type PDFDocument from "pdfkit";

type Doc = InstanceType<typeof PDFDocument>;
type Weight = "regular" | "bold" | "heading";

const FILES: Record<Weight, { latin: string; extended: string; arabic: string }> = {
  regular: {
    latin: "manrope-latin-400-normal.woff",
    extended: "manrope-latin-ext-400-normal.woff",
    arabic: "noto-sans-arabic-arabic-400-normal.woff",
  },
  bold: {
    latin: "manrope-latin-600-normal.woff",
    extended: "manrope-latin-ext-600-normal.woff",
    arabic: "noto-sans-arabic-arabic-600-normal.woff",
  },
  heading: {
    latin: "archivo-latin-600-normal.woff",
    extended: "archivo-latin-ext-600-normal.woff",
    arabic: "noto-sans-arabic-arabic-600-normal.woff",
  },
};
type Script = keyof (typeof FILES)["regular"];

export const fontPath = (file = FILES.regular.latin) =>
  path.join(process.cwd(), "src/assets/fonts", file);

const bidi = bidiFactory();
const ARABIC = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/;
const EXTENDED = /[\u0100-\u0130\u0132-\u0151\u0154-\u024f\u1e00-\u1eff]/;
const LATIN = /[\u0020-\u007e\u00a0-\u00ff\u0131\u0152\u0153\u2013\u2014\u2018-\u201e\u2022\u2026\u20ac\u2122]/;

const scriptOf = (char: string): Script =>
  ARABIC.test(char) ? "arabic" : EXTENDED.test(char) ? "extended" : "latin";

/** Cuts a line into pieces of one font and direction, in the order they are seen. */
function pieces(line: string) {
  const { levels } = bidi.getEmbeddingLevels(line, "auto");
  const found: { text: string; script: Script; level: number }[] = [];
  [...line].forEach((char, index) => {
    const last = found.at(-1);
    const script = scriptOf(char);
    if (last && last.script === script && last.level === levels[index]) last.text += char;
    else found.push({ text: char, script, level: levels[index] });
  });
  // Right-to-left parts are reversed, starting with the deepest ones.
  for (let level = Math.max(0, ...found.map((piece) => piece.level)); level > 0; level--) {
    for (let start = 0; start < found.length; start++) {
      let end = start;
      while (end < found.length && found[end].level >= level) end++;
      if (end > start) found.splice(start, end - start, ...found.slice(start, end).reverse());
      start = end;
    }
  }
  return found.map(({ text, script, level }) => ({
    script,
    // Arabic letters are turned around by the font. Signs between them are not.
    text:
      level % 2 && script !== "arabic"
        ? [...text].reverse().map((char) => bidi.getMirroredCharacter(char) ?? char).join("")
        : text,
  }));
}

/**
 * Writes text that may mix English and Arabic, and returns its height. pdfkit
 * alone uses one font per text and can't change direction inside a line.
 */
export function writeText(
  doc: Doc,
  value: string,
  {
    x,
    y,
    width,
    size = 9.5,
    weight = "regular",
    color = "#141312",
    align = "left",
    draw = true,
  }: {
    x: number;
    y: number;
    width: number;
    size?: number;
    weight?: Weight;
    color?: string;
    align?: "left" | "right";
    draw?: boolean;
  },
): number {
  const use = (script: Script) => doc.font(fontPath(FILES[weight][script])).fontSize(size);
  const measure = (line: string) =>
    pieces(line).reduce((sum, { text, script }) => sum + use(script).widthOfString(text), 0);

  // A sign that none of the fonts has, like an emoji, becomes a question mark.
  const clean = [...value.replace(/\s+/g, " ").trim()]
    .map((char) => (LATIN.test(char) || scriptOf(char) !== "latin" ? char : "?"))
    .join("");
  const lines = [""];
  for (const word of clean.split(" ")) {
    const line = lines.at(-1)!;
    if (line && measure(`${line} ${word}`) <= width) lines[lines.length - 1] = `${line} ${word}`;
    else {
      if (line) lines.push("");
      // Only a word that is wider than the column is cut.
      for (const char of measure(word) <= width ? [word] : [...word]) {
        if (lines.at(-1) && measure(lines.at(-1) + char) > width) lines.push("");
        lines[lines.length - 1] += char;
      }
    }
  }

  const lineHeight = size * 1.45;
  if (draw)
    lines.forEach((line, index) => {
      let left = align === "right" ? x + width - measure(line) : x;
      for (const { text, script } of pieces(line)) {
        // All on one baseline, whatever the font.
        use(script).fillColor(color).text(text, left, y + index * lineHeight + size, {
          lineBreak: false,
          baseline: "alphabetic",
        });
        left += doc.widthOfString(text);
      }
    });
  return lines.length * lineHeight;
}
