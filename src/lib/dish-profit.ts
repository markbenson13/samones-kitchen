import { splitEvenly } from "@/lib/money";

// Cost and profit per dish for a date range (Dashboard), from market costs
// tagged with a dish plus that dish's sales.
//
// - A cost tagged to one dish counts fully toward it.
// - A shared cost with its dishes ticked is split evenly across them (sibuyas
//   ₱30 over 3 dishes = ₱10 each), to the centavo.
// - An older shared cost with no dishes ticked is split across the listed
//   dishes in proportion to their sales (evenly if none sold anything).
// - Untagged costs aren't attributed to any dish; they're reported separately.
//
// Only dishes with at least one tagged or split cost are listed — a dish with
// sales but no tagged costs would otherwise show a misleading 100% margin.

export type DishCostInput = {
  foodItemId: string | null;
  isShared: boolean;
  sharedFoodItemIds?: string[];
  amount: number;
};
export type DishSalesInput = { foodItemId: string; revenue: number };

export type DishProfitRow = {
  foodItemId: string;
  sales: number;
  directCost: number;
  sharedCost: number;
  totalCost: number;
  profit: number;
  // null when there were no sales (a margin of -∞ isn't useful).
  margin: number | null;
};

export function computeDishProfit(costs: DishCostInput[], sales: DishSalesInput[]) {
  const directByDish = new Map<string, number>();
  const splitByDish = new Map<string, number>();
  let unsplitShared = 0;
  let sharedTotal = 0;
  let untagged = 0;
  const add = (map: Map<string, number>, id: string, amount: number) =>
    map.set(id, (map.get(id) ?? 0) + amount);

  for (const cost of costs) {
    if (cost.isShared) {
      sharedTotal += cost.amount;
      const dishes = [...new Set(cost.sharedFoodItemIds ?? [])];
      if (dishes.length === 0) {
        unsplitShared += cost.amount;
      } else {
        splitEvenly(cost.amount, dishes.length).forEach((part, i) => add(splitByDish, dishes[i], part));
      }
    } else if (cost.foodItemId) {
      add(directByDish, cost.foodItemId, cost.amount);
    } else {
      untagged += cost.amount;
    }
  }

  const salesByDish = new Map<string, number>();
  for (const sale of sales) add(salesByDish, sale.foodItemId, sale.revenue);

  const dishIds = [...new Set([...directByDish.keys(), ...splitByDish.keys()])];
  const listedSales = dishIds.reduce((sum, id) => sum + (salesByDish.get(id) ?? 0), 0);

  const rows: DishProfitRow[] = dishIds.map((foodItemId) => {
    const dishSales = salesByDish.get(foodItemId) ?? 0;
    const directCost = directByDish.get(foodItemId) ?? 0;
    const bySales =
      listedSales > 0 ? (unsplitShared * dishSales) / listedSales : unsplitShared / dishIds.length;
    const sharedCost = (splitByDish.get(foodItemId) ?? 0) + bySales;
    const totalCost = directCost + sharedCost;
    const profit = dishSales - totalCost;
    return {
      foodItemId,
      sales: dishSales,
      directCost,
      sharedCost,
      totalCost,
      profit,
      margin: dishSales > 0 ? profit / dishSales : null,
    };
  });
  rows.sort((a, b) => b.profit - a.profit);

  return {
    rows,
    sharedTotal,
    // Older shared costs can't be attributed when no dish has a cost yet.
    unallocatedShared: dishIds.length === 0 ? unsplitShared : 0,
    untaggedTotal: untagged,
  };
}
