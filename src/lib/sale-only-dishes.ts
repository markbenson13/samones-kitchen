import { prisma } from "@/lib/prisma";
import { utcDateKey } from "@/lib/date";
import { saleOnlyDishesByDate, type DayActivity } from "@/lib/trip-dishes";

// Server-side only. For each day in `dateWhere`, the dishes sold only at the
// Sale price that day (leftovers cooked earlier) — see saleOnlyDishesByDate.
// Market Costs leaves these out of that day's menu and dish choices.
export async function getSaleOnlyDishesByDate(dateWhere: { gte: Date; lte: Date } | { in: Date[] }) {
  const [sales, orders] = await Promise.all([
    prisma.sale.findMany({
      where: { date: dateWhere },
      select: { date: true, foodItemId: true, isSale: true, quantity: true, quantityMade: true },
    }),
    prisma.order.groupBy({
      by: ["date", "foodItemId", "isSale"],
      where: { date: dateWhere },
      _sum: { quantity: true },
    }),
  ]);
  const activity: DayActivity[] = [
    ...sales.map((sale) => ({
      date: utcDateKey(sale.date),
      foodItemId: sale.foodItemId,
      isSale: sale.isSale,
      // A Sale row's quantityMade is the leftover carried over, not cooking.
      amount: sale.quantity + (sale.isSale ? 0 : sale.quantityMade),
    })),
    ...orders.map((order) => ({
      date: utcDateKey(order.date),
      foodItemId: order.foodItemId,
      isSale: order.isSale,
      amount: order._sum.quantity ?? 0,
    })),
  ];
  return saleOnlyDishesByDate(activity);
}
