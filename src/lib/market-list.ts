// Turns a pasted shopping list (copied from Google Lens / iPhone Live Text,
// dictated, or typed) into Market Costs rows. One item per line; the LAST
// number on the line is the price, everything before it is the description:
//
//   "kamatis 120"            -> { description: "kamatis", amount: "120" }
//   "Liempo - ₱450.50"       -> { description: "Liempo", amount: "450.50" }
//   "gata 2 pcs 150"         -> { description: "gata 2 pcs", amount: "150" }
//   "Sitaw ............ 1,235" -> { description: "Sitaw", amount: "1235" }
//
// A line with no number keeps its text with a blank amount, so nothing the
// admin pasted is silently dropped — they fill the price in before saving.

export type MarketListRow = { description: string; amount: string };

const TRAILING_PRICE =
  /^(.*?)[\s:=\-–—.,]*(?:₱|php|p)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:php|pesos?)?\s*$/i;

export function parseMarketList(text: string): MarketListRow[] {
  const rows: MarketListRow[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    // Strip list bullets/numbering ("-", "*", "•", "1.", "2)") at the start.
    const line = rawLine.replace(/^\s*(?:[-*•]+|\d+[.)])\s+/, "").trim();
    if (!line) continue;

    const match = line.match(TRAILING_PRICE);
    const description = match?.[1]?.replace(/[\s:=\-–—.,]+$/, "").trim();
    if (match && description) {
      rows.push({ description, amount: match[2].replace(/,/g, "") });
    } else {
      rows.push({ description: line, amount: "" });
    }
  }
  return rows;
}
