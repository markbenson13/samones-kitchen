import { addDaysToKey } from "@/lib/date";
import { formatSellOutTime } from "@/lib/sell-out";

// Kitchen-planning analysis for the Insights page, from each day's Sales rows
// (tubs made vs sold) and orders. Only "cooked days" count: a regular
// (non-Sale) row with Tubs made filled in.

export type CookedDay = {
  date: string; // YYYY-MM-DD
  foodItemId: string;
  made: number;
  sold: number;
  unitPrice: number;
};

// Leftovers sold off at the Sale price within a few days (Sale rows).
export type SaleDay = { date: string; foodItemId: string; quantity: number };

const RECOVERY_DAYS = 3;

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index];
}

function byDish(days: CookedDay[]) {
  const map = new Map<string, CookedDay[]>();
  for (const day of days) {
    if (day.made <= 0) continue;
    const list = map.get(day.foodItemId) ?? [];
    list.push(day);
    map.set(day.foodItemId, list);
  }
  return map;
}

// ---- 1. Leftovers ----

export type LeftoverRow = {
  foodItemId: string;
  cookedDays: number;
  leftoverDays: number;
  leftoverTubs: number;
  // Of those, how many were sold later at the Sale price (within 3 days).
  soldLaterTubs: number;
  // Leftover tubs never sold, valued at the regular selling price.
  unsoldTubs: number;
  unsoldValue: number;
};

export function leftoverRanking(cooked: CookedDay[], saleDays: SaleDay[]): LeftoverRow[] {
  const salesByKey = new Map<string, number>();
  for (const sale of saleDays) {
    const key = `${sale.date}|${sale.foodItemId}`;
    salesByKey.set(key, (salesByKey.get(key) ?? 0) + sale.quantity);
  }

  const rows: LeftoverRow[] = [];
  for (const [foodItemId, days] of byDish(cooked)) {
    let leftoverDays = 0;
    let leftoverTubs = 0;
    let soldLaterTubs = 0;
    let unsoldValue = 0;
    for (const day of days) {
      const left = Math.max(0, day.made - day.sold);
      if (left === 0) continue;
      leftoverDays++;
      leftoverTubs += left;
      // Sold off as Sale on this or the next few days (capped at what was left).
      let later = 0;
      for (let offset = 0; offset <= RECOVERY_DAYS; offset++) {
        later += salesByKey.get(`${addDaysToKey(day.date, offset)}|${foodItemId}`) ?? 0;
      }
      later = Math.min(left, later);
      soldLaterTubs += later;
      unsoldValue += (left - later) * day.unitPrice;
    }
    if (leftoverTubs === 0) continue;
    rows.push({
      foodItemId,
      cookedDays: days.length,
      leftoverDays,
      leftoverTubs,
      soldLaterTubs,
      unsoldTubs: leftoverTubs - soldLaterTubs,
      unsoldValue: Math.round(unsoldValue * 100) / 100,
    });
  }
  return rows.sort((a, b) => b.unsoldValue - a.unsoldValue || b.leftoverTubs - a.leftoverTubs);
}

// ---- 2. What to cook ----

export type CookSuggestion = {
  foodItemId: string;
  cookedDays: number;
  soldOutDays: number;
  typicalMade: number;
  typicalSold: number;
  suggested: number;
  // "more" / "less" / "same" than what's usually made.
  change: "more" | "less" | "same";
  reason: string;
};

// From the most recent cooked days (up to `recentDays` per dish). Selling out
// alone doesn't mean more would sell — cooking close to the pre-orders sells
// out by design — so how EARLY it sells out decides (typical sell-out time,
// minutes after midnight, from the Fastest sellers ranking):
// - sells out (half the days or more) before noon → usual + 2
// - … by 3 PM → usual + 1
// - … later in the day, or time unknown → about right: usual
// - leftovers most days → enough for 3 out of 4 days (75th percentile sold)
const EARLY = 12 * 60;
const MIDDAY = 15 * 60;

export function cookSuggestions(
  cooked: CookedDay[],
  sellOutMinutes: Map<string, number> = new Map(),
  recentDays = 6
): CookSuggestion[] {
  const rows: CookSuggestion[] = [];
  for (const [foodItemId, all] of byDish(cooked)) {
    if (all.length < 2) continue;
    const days = [...all].sort((a, b) => b.date.localeCompare(a.date)).slice(0, recentDays);
    const soldOutDays = days.filter((day) => day.sold >= day.made).length;
    const typicalMade = Math.round(median(days.map((day) => day.made)));
    const typicalSold = Math.round(median(days.map((day) => day.sold)));
    const rate = soldOutDays / days.length;

    let suggested: number;
    let reason: string;
    const soldOut = `Sold out ${soldOutDays} of ${days.length} recent days`;
    const time = sellOutMinutes.get(foodItemId);
    if (rate >= 0.5) {
      if (time !== undefined && time < EARLY) {
        suggested = typicalMade + 2;
        reason = `${soldOut}, usually by ${formatSellOutTime(time)} — people want more than is made.`;
      } else if (time !== undefined && time < MIDDAY) {
        suggested = typicalMade + 1;
        reason = `${soldOut}, usually by ${formatSellOutTime(time)} — a little more would likely sell.`;
      } else {
        suggested = typicalMade;
        reason =
          time !== undefined
            ? `${soldOut}, but not until about ${formatSellOutTime(time)} — about the right amount.`
            : `${soldOut}; when it sells out isn't known, so keep the usual amount.`;
      }
    } else {
      // Leftovers most days: never suggest more than is usually made.
      const enough = Math.max(1, Math.ceil(percentile(days.map((day) => day.sold), 0.75)));
      suggested = Math.min(typicalMade, enough);
      reason =
        suggested < typicalMade
          ? `Leftovers on ${days.length - soldOutDays} of ${days.length} recent days; usually sells about ${typicalSold} — ${suggested} covers 3 out of 4 days.`
          : `Leftovers on ${days.length - soldOutDays} of ${days.length} recent days, but some days need the usual amount — keep it.`;
    }
    rows.push({
      foodItemId,
      cookedDays: days.length,
      soldOutDays,
      typicalMade,
      typicalSold,
      suggested,
      change: suggested > typicalMade ? "more" : suggested < typicalMade ? "less" : "same",
      reason,
    });
  }
  // Biggest changes first — those are the ones worth acting on.
  return rows.sort(
    (a, b) =>
      Math.abs(b.suggested - b.typicalMade) - Math.abs(a.suggested - a.typicalMade) ||
      b.cookedDays - a.cookedDays
  );
}

// ---- 3. Days of the week ----

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type DaySales = { date: string; foodItemId: string; quantity: number; amount: number };
export type DayOrder = { date: string; batchKey: string };

export type WeekdayRow = {
  weekday: number; // 0 = Sunday
  days: number; // how many of that weekday had sales in the range
  avgSales: number;
  avgOrders: number;
  // Best sellers on that weekday, by tubs sold per day it was on sale.
  topDishes: { foodItemId: string; avgSold: number }[];
};

export function weekdayPatterns(
  sales: DaySales[],
  orders: DayOrder[],
  includeDish: (foodItemId: string) => boolean,
  topCount = 3
): WeekdayRow[] {
  const weekdayOf = (date: string) => new Date(date).getUTCDay();
  const salesByDate = new Map<string, number>();
  const dishByWeekday = new Map<number, Map<string, { sold: number; days: Set<string> }>>();
  for (const sale of sales) {
    salesByDate.set(sale.date, (salesByDate.get(sale.date) ?? 0) + sale.amount);
    if (!includeDish(sale.foodItemId)) continue;
    const weekday = weekdayOf(sale.date);
    const dishes = dishByWeekday.get(weekday) ?? new Map();
    const stat = dishes.get(sale.foodItemId) ?? { sold: 0, days: new Set<string>() };
    stat.sold += sale.quantity;
    stat.days.add(sale.date);
    dishes.set(sale.foodItemId, stat);
    dishByWeekday.set(weekday, dishes);
  }
  const batchesByDate = new Map<string, Set<string>>();
  for (const order of orders) {
    const set = batchesByDate.get(order.date) ?? new Set<string>();
    set.add(order.batchKey);
    batchesByDate.set(order.date, set);
  }

  return WEEKDAYS.map((_, weekday) => {
    const dates = [...salesByDate.keys()].filter((date) => weekdayOf(date) === weekday);
    const totalSales = dates.reduce((sum, date) => sum + (salesByDate.get(date) ?? 0), 0);
    const totalOrders = dates.reduce((sum, date) => sum + (batchesByDate.get(date)?.size ?? 0), 0);
    const topDishes = [...(dishByWeekday.get(weekday) ?? new Map()).entries()]
      .map(([foodItemId, stat]) => ({ foodItemId, avgSold: stat.sold / stat.days.size }))
      .sort((a, b) => b.avgSold - a.avgSold)
      .slice(0, topCount);
    return {
      weekday,
      days: dates.length,
      avgSales: dates.length ? totalSales / dates.length : 0,
      avgOrders: dates.length ? totalOrders / dates.length : 0,
      topDishes,
    };
  });
}
