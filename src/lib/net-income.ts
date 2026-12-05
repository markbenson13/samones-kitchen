import { addDaysToKey } from "@/lib/date";
import { splitEvenly } from "@/lib/money";

// Net income per Sales row (a dish on a day): its sales minus what it cost.
//
// - Dishes: the market costs tagged to that dish on that day (Market Costs
//   saves each item on its dish's menu day), plus its even share of shared
//   ingredients. Leftovers sold as Sale on a later day carry no cost — it was
//   counted on the day the dish was cooked.
// - Rice: bought in bulk about twice a month (as an expense), so each
//   purchase is spread over the rice servings sold until the next purchase.
//   The current bag (no next purchase yet) uses the previous bag's cost per
//   serving as an estimate.
// - Unknown cost (no tagged market costs for that day — e.g. days before
//   tagging existed): null, shown as "—" rather than a fake 100% profit.

// ---- Dishes ----

export type TaggedCost = {
  date: string;
  foodItemId: string | null;
  isShared: boolean;
  sharedFoodItemIds: string[];
  amount: number;
};

const dayKey = (date: string, foodItemId: string) => `${date}|${foodItemId}`;

// Each dish's ingredient cost per day: { "2026-12-04|sinigang": 875 }.
// Older shared costs with no dishes ticked can't be attributed to a dish.
export function dishCostsByDay(costs: TaggedCost[]): Map<string, number> {
  const byDay = new Map<string, number>();
  const add = (key: string, amount: number) =>
    byDay.set(key, Math.round(((byDay.get(key) ?? 0) + amount) * 100) / 100);
  for (const cost of costs) {
    if (cost.isShared) {
      const dishes = [...new Set(cost.sharedFoodItemIds)];
      splitEvenly(cost.amount, dishes.length).forEach((part, i) =>
        add(dayKey(cost.date, dishes[i]), part)
      );
    } else if (cost.foodItemId) {
      add(dayKey(cost.date, cost.foodItemId), cost.amount);
    }
  }
  return byDay;
}

// How many days back a Sale-only row can be the leftover of a cooked batch.
const LEFTOVER_DAYS = 3;

export type SaleRowInput = {
  date: string;
  foodItemId: string;
  isSale: boolean;
};

// The ingredient cost a dish's Sales row carries. A day's cost goes on its
// regular (non-Sale) row; a Sale row that day then carries none. A day with
// only a Sale row carries the day's cost if there is one (cooked and sold at
// a discount the same day), or none if the dish was cooked in the last few
// days (leftovers). Otherwise the cost is unknown (null).
export function dishRowCost(
  row: SaleRowInput,
  costsByDay: Map<string, number>,
  hasRegularRow: (date: string, foodItemId: string) => boolean
): number | null {
  const cost = costsByDay.get(dayKey(row.date, row.foodItemId));
  if (!row.isSale) return cost ?? null;
  if (hasRegularRow(row.date, row.foodItemId)) return 0;
  if (cost !== undefined) return cost;
  for (let back = 1; back <= LEFTOVER_DAYS; back++) {
    if (costsByDay.has(dayKey(addDaysToKey(row.date, -back), row.foodItemId))) return 0;
  }
  return null;
}

// ---- Rice ----

// "Rice", "Bigas", "Bigas - Benson", "Rice 5kg" — but not "Fried rice" dishes
// (only purchases are checked, which are logged by ingredient name).
export function isRicePurchase(description: string) {
  return /^\s*(rice|bigas)(?![\p{L}])/iu.test(description);
}

export type RicePurchase = { date: string; amount: number };
export type RiceSale = { date: string; quantity: number };

// Cost per rice serving on a given day: the purchase covering that day
// divided by the servings sold from that purchase until the next one.
export function riceCostPerServing(purchases: RicePurchase[], sales: RiceSale[]) {
  // Same-day purchases count as one.
  const byDate = new Map<string, number>();
  for (const p of purchases) byDate.set(p.date, (byDate.get(p.date) ?? 0) + p.amount);
  const periods = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, amount], i, all) => ({ start: date, end: all[i + 1]?.[0] ?? null, amount }));

  const perServing = periods.map((period) => {
    const servings = sales
      .filter((s) => s.date >= period.start && (period.end === null || s.date < period.end))
      .reduce((sum, s) => sum + s.quantity, 0);
    return servings > 0 ? period.amount / servings : null;
  });

  return (date: string): { perServing: number; estimated: boolean } | null => {
    let index = -1;
    for (let i = 0; i < periods.length; i++) if (periods[i].start <= date) index = i;
    if (index === -1) return null; // before the first recorded purchase
    const isCurrentBag = periods[index].end === null;
    if (isCurrentBag && index > 0 && perServing[index - 1] !== null) {
      return { perServing: perServing[index - 1]!, estimated: true };
    }
    const value = perServing[index];
    return value === null ? null : { perServing: value, estimated: isCurrentBag };
  };
}
