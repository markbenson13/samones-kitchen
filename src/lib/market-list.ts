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

// `dish` is "" (untagged), SHARED_DISH, EXPENSE_DISH, or a FoodItem id.
// `sharedWith` lists the dishes a SHARED_DISH row is split across.
export type MarketListRow = {
  description: string;
  amount: string;
  dish?: string;
  sharedWith?: string[];
};

// Form/action value for an ingredient used across several dishes.
export const SHARED_DISH = "shared";

// Form/action value for a purchase that isn't for a menu dish (rice,
// utensils, ingredients for stock-tracked desserts): saved on the Expenses
// page under EXPENSE_CATEGORY instead of as a market cost.
export const EXPENSE_DISH = "expense";
export const EXPENSE_CATEGORY = "Market supplies";

// Converts between the form's dish value and MarketCost's columns. Only a
// shared row keeps its sharedWith list.
export function dishToColumns(dish: string | undefined | null, sharedWith: string[] = []) {
  if (dish === SHARED_DISH) {
    return { foodItemId: null, isShared: true, sharedFoodItemIds: [...new Set(sharedWith)] };
  }
  return { foodItemId: dish || null, isShared: false, sharedFoodItemIds: [] as string[] };
}

export function columnsToDish(cost: { foodItemId: string | null; isShared: boolean }) {
  return cost.isShared ? SHARED_DISH : (cost.foodItemId ?? "");
}

const TRAILING_PRICE =
  /^(.*?)[\s:=\-–—.,]*(?:₱|php|p)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:php|pesos?)?\s*$/i;

// "LIEMPO 2KG" / "liempo 2kg" -> "Liempo 2kg". Also collapses repeated
// spaces. Note it lowercases everything after the first letter, so an
// acronym like "MSG" becomes "Msg".
export function toSentenceCase(text: string): string {
  const lower = text.trim().replace(/\s+/g, " ").toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

// Two descriptions count as the same item if they match ignoring case,
// spaces and punctuation ("Liempo 2kg" == "liempo 2 kg."). Also the lookup
// key for remembering which dish an ingredient was last tagged with.
export function itemKey(description: string) {
  return description.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

// Adds scanned/pasted rows to the form's current rows without duplicates —
// e.g. when the same list is scanned twice. Blank rows are dropped, rows the
// admin already has are kept as they are (an imported duplicate only fills
// in a missing price or dish), and imported descriptions are sentence-cased.
export function mergeMarketRows<T extends MarketListRow>(
  existing: T[],
  imported: T[]
): { rows: T[]; added: number; skipped: number } {
  const rows = existing.filter((row) => row.description.trim() || row.amount.trim());
  const indexByKey = new Map<string, number>();
  rows.forEach((row, i) => {
    const key = itemKey(row.description);
    if (key && !indexByKey.has(key)) indexByKey.set(key, i);
  });

  let added = 0;
  let skipped = 0;
  for (const row of imported) {
    const description = toSentenceCase(row.description);
    const key = itemKey(description);
    if (!key) continue;
    const existingIndex = indexByKey.get(key);
    if (existingIndex !== undefined) {
      skipped++;
      const current = rows[existingIndex];
      const fill: Partial<MarketListRow> = {};
      if (!current.amount.trim() && row.amount.trim()) fill.amount = row.amount;
      if (!current.dish && row.dish) {
        fill.dish = row.dish;
        fill.sharedWith = row.sharedWith ?? [];
      }
      if (Object.keys(fill).length > 0) rows[existingIndex] = { ...current, ...fill };
      continue;
    }
    indexByKey.set(key, rows.length);
    rows.push({ ...row, description });
    added++;
  }
  return { rows, added, skipped };
}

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
