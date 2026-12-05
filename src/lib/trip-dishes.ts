import { addDaysToKey } from "@/lib/date";
import { splitEvenly } from "@/lib/money";

// One market trip usually buys ingredients for more than one day of cooking,
// so a Market Costs entry's "For dish" choices come from the menus of every
// day the trip covers, not just the trip date.

export type Dish = { id: string; name: string };

// Older food items like "Porkchop sale" / "Chopsuey - Sale" / "Sale gulay"
// are discounted copies of real dishes, made before orders had their own
// "Sale" checkbox. Ingredients are bought for the real dish, so these are
// left out of the Market Costs dish choices to avoid duplicates. Matches
// "sale" only as a whole word ("Wholesale" is not a sale copy).
export function isSaleCopy(name: string) {
  return /(^|[^\p{L}])sale($|[^\p{L}])/iu.test(name);
}

// Rice and Utensils are add-ons bought separately and logged on Expenses,
// not dishes cooked from a market trip. Exact names, so a real dish like
// "Fried Rice" still shows. Add a name here for a new add-on of that kind.
const ADD_ON_NAMES = new Set(["rice", "utensil", "utensils"]);

export function isAddOnOrSaleCopy(name: string) {
  return isSaleCopy(name) || ADD_ON_NAMES.has(name.trim().toLowerCase());
}

// Menu items Market Costs never tags ingredients to: add-ons, sale copies,
// and items stock-tracked on the Inventory page (desserts like the grahams,
// made in a batch and sold every day until supplies last — their ingredients
// go to Expenses instead).
export function isExcludedFromMarketCosts(dish: { name: string; inventoryTracked: boolean }) {
  return dish.inventoryTracked || isAddOnOrSaleCopy(dish.name);
}

// Which day each market item is logged on: the day its dish is on the menu
// (from the trip's day-grouped dishes), so costs line up with the menu.
// A shared item whose dishes are on different days becomes one part per day
// — its amount split evenly per dish, then added up per day:
// sibuyas ₱30 for Sinigang (Dec 4), Pakbet (Dec 4), Adobo (Dec 5)
//   -> [{ Dec 4, ₱20, [Sinigang, Pakbet] }, { Dec 5, ₱10, [Adobo] }].
// Dishes without a known day (no menu) fall back to the trip date.
export function datedParts(
  amount: number,
  dishIds: string[],
  dishDates: Record<string, string>,
  tripDate: string
): { date: string; amount: number; dishIds: string[] }[] {
  if (dishIds.length === 0) return [{ date: tripDate, amount, dishIds: [] }];
  const shares = splitEvenly(amount, dishIds.length);
  const byDate = new Map<string, { amount: number; dishIds: string[] }>();
  dishIds.forEach((id, i) => {
    const date = dishDates[id] ?? tripDate;
    const part = byDate.get(date) ?? { amount: 0, dishIds: [] };
    part.amount = Math.round((part.amount + shares[i]) * 100) / 100;
    part.dishIds.push(id);
    byDate.set(date, part);
  });
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, part]) => ({ date, ...part }));
}

// The trip date and the following days it covers: ("2026-12-05", 2) ->
// ["2026-12-05", "2026-12-06"].
export function coveredDates(tripDate: string, days: number): string[] {
  return Array.from({ length: Math.max(1, days) }, (_, i) => addDaysToKey(tripDate, i));
}

// A dish is "sale only" on a day when everything sold of it that day was
// tagged Sale — leftovers of a batch cooked earlier (e.g. Batchoy Tagalog
// cooked Dec 2, its leftovers sold as Sale on Dec 3). It's on that day's menu
// only so Orders can sell it; its ingredients belong to the day it was
// cooked, so Market Costs leaves it out of that day. Any regular (non-Sale)
// activity that day — a regular sale, tubs made, a regular order — means it
// was cooked that day.
export type DayActivity = { date: string; foodItemId: string; isSale: boolean; amount: number };

export function saleOnlyDishesByDate(activity: DayActivity[]): Record<string, string[]> {
  const sold = new Map<string, { sale: boolean; regular: boolean }>();
  for (const { date, foodItemId, isSale, amount } of activity) {
    if (amount <= 0) continue;
    const key = `${date}|${foodItemId}`;
    const entry = sold.get(key) ?? { sale: false, regular: false };
    if (isSale) entry.sale = true;
    else entry.regular = true;
    sold.set(key, entry);
  }
  const result: Record<string, string[]> = {};
  for (const [key, entry] of sold) {
    if (!entry.sale || entry.regular) continue;
    const [date, foodItemId] = key.split("|");
    (result[date] ??= []).push(foodItemId);
  }
  return result;
}

// The dishes on the covered days' menus, grouped by day for the picker. A
// dish on several of those days is listed once, under its first day, and
// add-ons, sale copies and that day's sale-only leftovers are left out. The
// caller removes Inventory-tracked items (isExcludedFromMarketCosts) from
// both lists first. When none of the days has a menu, every dish is offered.
export function tripDishes(
  dates: string[],
  menuByDate: Record<string, Dish[]>,
  allDishes: Dish[],
  saleOnlyByDate: Record<string, string[]> = {}
) {
  const seen = new Set<string>();
  const groups: { date: string; dishes: Dish[] }[] = [];
  for (const date of dates) {
    const saleOnly = new Set(saleOnlyByDate[date] ?? []);
    const dishes = (menuByDate[date] ?? []).filter((dish) => {
      if (seen.has(dish.id) || isAddOnOrSaleCopy(dish.name) || saleOnly.has(dish.id)) {
        return false;
      }
      seen.add(dish.id);
      return true;
    });
    if (dishes.length > 0) groups.push({ date, dishes: dishes.map(({ id, name }) => ({ id, name })) });
  }
  const hasMenu = groups.length > 0;
  return {
    hasMenu,
    groups,
    options: hasMenu ? groups.flatMap((group) => group.dishes) : allDishes,
  };
}
