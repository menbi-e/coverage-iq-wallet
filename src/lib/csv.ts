/**
 * One spreadsheet cell. Excel runs text that starts with = + - or @ as a
 * formula, so such text gets a ' in front. Plain numbers are left alone.
 */
function cell(value: string): string {
  const isNumber = /^-?\d+(\.\d+)?$/.test(value);
  const safe = !isNumber && /^[\s]*[=+\-@\t\r\n＝＋－＠]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** The mark at the start makes Excel read Arabic and accents correctly. */
export function toCsv(rows: string[][]): string {
  return "\uFEFF" + rows.map((row) => row.map(cell).join(",") + "\r\n").join("");
}
