import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/money";
import { addDaysToKey, formatRangeDate, toDateInputValue, utcDateKey } from "@/lib/date";
import { cookSuggestions, leftoverRanking, weekdayPatterns } from "@/lib/insights";
import { sellOutRanking } from "@/lib/sell-out";
import { isAddOnOrSaleCopy } from "@/lib/trip-dishes";
import { FilterForm } from "@/components/filter-form";
import { SubmitButton } from "@/components/submit-button";
import { InsightsTabs } from "./insights-tabs";

// Kitchen planning: leftovers, how much to cook, and which days sell best,
// for a date range (recent demand matters most, so the default is 90 days).
const DEFAULT_RANGE_DAYS = 90;

export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { from: fromParam, to: toParam } = await searchParams;
  const isDateKey = (value?: string) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? "");
  const today = toDateInputValue(new Date());
  const to = isDateKey(toParam) ? toParam! : today;
  const from = isDateKey(fromParam) ? fromParam! : addDaysToKey(to, -(DEFAULT_RANGE_DAYS - 1));

  const fromDate = new Date(from);
  const toExclusive = new Date(addDaysToKey(to, 1));
  // Leftovers sold off as Sale up to 3 days after a cooked day still count.
  const salesUntil = new Date(addDaysToKey(to, 4));

  const [sales, orders, foodItems, stockTracked] = await Promise.all([
    prisma.sale.findMany({
      where: { date: { gte: fromDate, lt: salesUntil } },
      select: {
        date: true,
        foodItemId: true,
        isSale: true,
        quantity: true,
        quantityMade: true,
        unitPrice: true,
        totalAmount: true,
      },
    }),
    prisma.order.findMany({
      where: { date: { gte: fromDate, lt: toExclusive } },
      select: {
        date: true,
        orderGroupId: true,
        id: true,
        foodItemId: true,
        quantity: true,
        isSale: true,
        createdAt: true,
      },
    }),
    prisma.foodItem.findMany({ select: { id: true, name: true, category: true } }),
    prisma.inventory.findMany({ select: { foodItemId: true } }),
  ]);

  // Cooked dishes only: not Rice, Utensils, sale copies or stock-tracked
  // desserts (made in a batch, sold from stock).
  const stockTrackedIds = new Set(stockTracked.map((item) => item.foodItemId));
  const nameById = new Map(foodItems.map((item) => [item.id, item.name]));
  const isCookedDish = (foodItemId: string) =>
    !stockTrackedIds.has(foodItemId) && !isAddOnOrSaleCopy(nameById.get(foodItemId) ?? "");

  const inRange = sales.filter((sale) => sale.date < toExclusive);
  const cooked = inRange
    .filter((sale) => !sale.isSale && sale.quantityMade > 0 && isCookedDish(sale.foodItemId))
    .map((sale) => ({
      date: utcDateKey(sale.date),
      foodItemId: sale.foodItemId,
      made: sale.quantityMade,
      sold: sale.quantity,
      unitPrice: toNumber(sale.unitPrice.toString()),
    }));

  const leftovers = leftoverRanking(
    cooked,
    sales
      .filter((sale) => sale.isSale)
      .map((sale) => ({ date: utcDateKey(sale.date), foodItemId: sale.foodItemId, quantity: sale.quantity }))
  );
  // How early each dish typically sells out in this range — what "What to
  // cook" bases its suggestions on (selling out late means it's about right).
  const sellOutMinutes = new Map(
    sellOutRanking(
      cooked,
      orders
        .filter((order) => !order.isSale)
        .map((order) => ({
          date: utcDateKey(order.date),
          foodItemId: order.foodItemId,
          quantity: order.quantity,
          enteredAt: order.createdAt,
        })),
      1
    ).map((row) => [row.foodItemId, row.typicalMinutes])
  );
  const suggestions = cookSuggestions(cooked, sellOutMinutes);
  const weekdays = weekdayPatterns(
    inRange.map((sale) => ({
      date: utcDateKey(sale.date),
      foodItemId: sale.foodItemId,
      quantity: sale.quantity,
      amount: toNumber(sale.totalAmount.toString()),
    })),
    orders.map((order) => ({ date: utcDateKey(order.date), batchKey: order.orderGroupId ?? order.id })),
    isCookedDish,
    // All dishes per weekday; the page filters by category and shows the top 3.
    Number.POSITIVE_INFINITY
  );

  const dishes = Object.fromEntries(
    foodItems.map((item) => [item.id, { name: item.name, category: item.category }])
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-brand-brown">Insights</h1>
        <p className="mt-1 text-sm text-brand-brown-light">
          Plan the cooking: what&apos;s left over, how much to make, and which days sell best —{" "}
          {formatRangeDate(fromDate)} to {formatRangeDate(new Date(to))}.
        </p>
      </div>

      <FilterForm suppressHydrationWarning className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-medium text-brand-brown-light">From</label>
          <input suppressHydrationWarning
            name="from"
            type="date"
            defaultValue={from}
            className="mt-1 rounded-md border border-brand-tan px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-brand-brown-light">To</label>
          <input suppressHydrationWarning
            name="to"
            type="date"
            defaultValue={to}
            className="mt-1 rounded-md border border-brand-tan px-3 py-2 text-sm"
          />
        </div>
        <SubmitButton
          pendingText="Applying…"
          className="rounded-md bg-brand-red px-4 py-2 text-sm font-medium text-white hover:bg-brand-red-dark"
        >
          Apply
        </SubmitButton>
        <Link
          href="/insights"
          className="rounded-md border border-brand-tan px-4 py-2 text-sm font-medium text-brand-brown hover:bg-brand-cream"
        >
          Last {DEFAULT_RANGE_DAYS} days
        </Link>
      </FilterForm>

      <InsightsTabs
        dishes={dishes}
        leftovers={leftovers}
        suggestions={suggestions}
        weekdays={weekdays}
      />
    </div>
  );
}
