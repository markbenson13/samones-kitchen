import { EXPENSE_DISH, SHARED_DISH, itemKey } from "@/lib/market-list";

// What the app remembers about each ingredient from past market trips, so
// the "For dish" column fills itself and only amounts need checking (prices
// change; what an ingredient is bought for mostly doesn't).

// One past purchase, newest first: tagged to one dish, shared across dishes,
// or sent to Expenses.
export type MemoryRecord =
  | { description: string; kind: "dish"; dishIds: [string] }
  | { description: string; kind: "shared"; dishIds: string[] }
  | { description: string; kind: "expense" };

// Every dish the ingredient has been used for (most recent first), and
// whether its latest purchase went to Expenses.
export type DishMemoryEntry = { dishes: string[]; expense: boolean };

export function buildDishMemory(records: MemoryRecord[]): Record<string, DishMemoryEntry> {
  const memory: Record<string, DishMemoryEntry> = {};
  for (const record of records) {
    const key = itemKey(record.description);
    if (!key) continue;
    const isFirst = !(key in memory);
    const entry = (memory[key] ??= { dishes: [], expense: false });
    if (record.kind === "expense") {
      if (isFirst) entry.expense = true;
      continue;
    }
    for (const id of record.dishIds) {
      if (!entry.dishes.includes(id)) entry.dishes.push(id);
    }
  }
  return memory;
}

// Picks the tag for an ingredient on this trip, given the trip's dish
// choices (in menu order):
// - latest purchase went to Expenses -> Expenses
// - exactly one remembered dish is on this trip -> that dish
// - two or more are -> Shared across exactly those
// - none -> nothing remembered (null), so the scan's guess or manual choice applies
export function resolveRemembered(
  entry: DishMemoryEntry | undefined,
  tripDishIds: string[]
): { dish: string; sharedWith: string[] } | null {
  if (!entry) return null;
  if (entry.expense) return { dish: EXPENSE_DISH, sharedWith: [] };
  const remembered = new Set(entry.dishes);
  const onTrip = tripDishIds.filter((id) => remembered.has(id));
  if (onTrip.length === 1) return { dish: onTrip[0], sharedWith: [] };
  if (onTrip.length > 1) return { dish: SHARED_DISH, sharedWith: onTrip };
  return null;
}
