import { itemKey } from "@/lib/market-list";

// Market Costs rows marked "→ Expenses" are saved on the Expenses page
// automatically, so the same purchase can easily end up there twice: the
// same list saved again, or the admin also typing it on the Expenses page.
//
// Two expenses are the same purchase when they're on the same day, for the
// same amount, and for the same item — names compared ignoring case, spaces
// and punctuation, and allowing one to add detail ("Rice" vs "Rice 5kg").

export type ExpenseLike = { description: string; amount: number; date: string };

function cents(amount: number) {
  return Math.round(amount * 100);
}

function sameItem(a: string, b: string) {
  const keyA = itemKey(a);
  const keyB = itemKey(b);
  if (!keyA || !keyB) return false;
  if (keyA === keyB) return true;
  const [shorter, longer] = keyA.length <= keyB.length ? [keyA, keyB] : [keyB, keyA];
  // A short prefix like "r" shouldn't match everything starting with it.
  return shorter.length >= 3 && longer.startsWith(shorter);
}

export function isSameExpense(a: ExpenseLike, b: ExpenseLike) {
  return a.date === b.date && cents(a.amount) === cents(b.amount) && sameItem(a.description, b.description);
}

// Splits `incoming` into new expenses and ones already in `existing` (or
// repeated within `incoming` itself).
export function withoutDuplicateExpenses<T extends ExpenseLike>(incoming: T[], existing: ExpenseLike[]) {
  const kept: T[] = [];
  const duplicates: T[] = [];
  for (const item of incoming) {
    if ([...existing, ...kept].some((other) => isSameExpense(item, other))) duplicates.push(item);
    else kept.push(item);
  }
  return { kept, duplicates };
}
