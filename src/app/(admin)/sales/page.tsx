import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/money";
import {
  toDateInputValue,
  utcDateKey,
  formatGroupDate,
  formatRangeDate,
} from "@/lib/date";
import { getDailyMenuByDate } from "@/lib/daily-menu";
import {
  dishCostsByDay,
  dishRowCost,
  isRicePurchase,
  riceCostPerServing,
} from "@/lib/net-income";
import { upsertSale, deleteSale, deleteSales } from "@/app/actions/sales";
import { SalesSection } from "./sales-section";
import { Pagination } from "@/components/pagination";
import { SubmitButton } from "@/components/submit-button";
import { FilterForm } from "@/components/filter-form";

const DEFAULT_RANGE_DAYS = 30;
const PAGE_SIZE = 25;

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    from?: string;
    to?: string;
    search?: string;
    foodItemId?: string;
  }>;
}) {
  const {
    page: pageParam,
    from: fromParam,
    to: toParam,
    search: searchParam,
    foodItemId: foodItemIdParam,
  } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);
  const search = searchParam?.trim() || undefined;
  // The dropdown's own "All" option submits the literal string "All" (its
  // defaultValue) whenever the form is applied without changing it — that
  // must not become a real `{ foodItemId: "All" }` filter, or it silently
  // zeroes out every result whenever another field (date range, search) is
  // the only thing actually being filtered on.
  const foodItemIdFilter =
    foodItemIdParam && foodItemIdParam !== "All" ? foodItemIdParam : undefined;

  // Local calendar date (matching toDateInputValue's own convention below),
  // not a bare UTC-midnight snap — those two disagree for up to a day
  // depending on server timezone, same reasoning as Dashboard/Market Costs.
  const todayDate = new Date(toDateInputValue(new Date()));
  const defaultFrom = new Date(todayDate);
  defaultFrom.setUTCDate(defaultFrom.getUTCDate() - (DEFAULT_RANGE_DAYS - 1));

  const fromDate = fromParam ? new Date(fromParam) : defaultFrom;
  const toDate = toParam ? new Date(toParam) : todayDate;
  // `lt` the day after `to` so the whole `to` day (stored at UTC midnight) is included.
  const toDateExclusive = new Date(toDate);
  toDateExclusive.setUTCDate(toDateExclusive.getUTCDate() + 1);

  const where = {
    date: { gte: fromDate, lt: toDateExclusive },
    ...(search
      ? { foodItem: { name: { contains: search, mode: "insensitive" as const } } }
      : {}),
    ...(foodItemIdFilter ? { foodItemId: foodItemIdFilter } : {}),
  };

  // Costs for Net income: a Sale row can be the leftover of a dish cooked up
  // to 3 days earlier, so tagged costs are loaded from a little before the range.
  const costsFrom = new Date(fromDate);
  costsFrom.setUTCDate(costsFrom.getUTCDate() - 3);

  const [
    sales,
    salesCount,
    allFoodItemsWithSaleCount,
    menuByDate,
    taggedCosts,
    rangeRows,
    riceExpenses,
    riceSales,
  ] = await Promise.all([
      prisma.sale.findMany({
        where,
        orderBy: { date: "desc" },
        include: { foodItem: true },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      prisma.sale.count({ where }),
      // One fetch of every food item (the table's tiny) covers both the
      // Record-sale form's dropdown (active only) and the filter dropdown
      // (includes inactive/discontinued items too, so filtering sales
      // history can still find a discontinued item's past entries) —
      // split by isActive/sale count in JS instead of two separate queries.
      prisma.foodItem.findMany({
        orderBy: { name: "asc" },
        include: { _count: { select: { sales: true } } },
      }),
      getDailyMenuByDate(),
      // Market costs tagged to a dish (directly or shared), for each row's cost.
      prisma.marketCost.findMany({
        where: {
          date: { gte: costsFrom, lt: toDateExclusive },
          OR: [{ foodItemId: { not: null } }, { isShared: true }],
        },
        select: { date: true, foodItemId: true, isShared: true, sharedFoodItemIds: true, amount: true },
      }),
      // Every row in the range (not just this page), to know which days a
      // dish had a regular (non-Sale) row.
      prisma.sale.findMany({
        where: { date: { gte: costsFrom, lt: toDateExclusive } },
        select: { date: true, foodItemId: true, isSale: true },
      }),
      // Rice purchases (logged as expenses, "Rice"/"Bigas") and every rice
      // sale, to spread each bag over the servings it covered.
      prisma.expense.findMany({
        where: {
          OR: [
            { description: { contains: "rice", mode: "insensitive" } },
            { description: { contains: "bigas", mode: "insensitive" } },
          ],
        },
        select: { date: true, description: true, amount: true },
      }),
      prisma.sale.findMany({
        where: { foodItem: { name: { equals: "Rice", mode: "insensitive" } } },
        select: { date: true, quantity: true },
      }),
    ]);

  const costsByDay = dishCostsByDay(
    taggedCosts.map((cost) => ({
      date: utcDateKey(cost.date),
      foodItemId: cost.foodItemId,
      isShared: cost.isShared,
      sharedFoodItemIds: cost.sharedFoodItemIds,
      amount: toNumber(cost.amount.toString()),
    }))
  );
  const regularRows = new Set(
    rangeRows.filter((row) => !row.isSale).map((row) => `${utcDateKey(row.date)}|${row.foodItemId}`)
  );
  const ricePurchases = riceExpenses
    .filter((expense) => isRicePurchase(expense.description))
    .map((expense) => ({ date: utcDateKey(expense.date), amount: toNumber(expense.amount.toString()) }));
  // Rice is bought about twice a month; a long gap since the last logged
  // purchase usually means newer purchases weren't logged, so rice's cost
  // is still being estimated from an old bag.
  const lastRicePurchase = ricePurchases.map((p) => p.date).sort().at(-1) ?? null;
  const ricePurchaseIsStale =
    lastRicePurchase !== null &&
    (todayDate.getTime() - new Date(lastRicePurchase).getTime()) / 86_400_000 > 21;
  const riceCost = riceCostPerServing(
    ricePurchases,
    riceSales.map((sale) => ({ date: utcDateKey(sale.date), quantity: sale.quantity }))
  );

  // Cost and net income of one Sales row (null cost = unknown, shown as "—").
  function costOf(sale: (typeof sales)[number], totalAmount: number) {
    const date = utcDateKey(sale.date);
    if (sale.foodItem.name.trim().toLowerCase() === "rice") {
      const rice = riceCost(date);
      if (!rice) return { cost: null, netIncome: null, costEstimated: false };
      const cost = Math.round(rice.perServing * sale.quantity * 100) / 100;
      return { cost, netIncome: totalAmount - cost, costEstimated: rice.estimated };
    }
    const cost = dishRowCost(
      { date, foodItemId: sale.foodItemId, isSale: sale.isSale },
      costsByDay,
      (d, id) => regularRows.has(`${d}|${id}`)
    );
    return { cost, netIncome: cost === null ? null : totalAmount - cost, costEstimated: false };
  }

  const foodItems = allFoodItemsWithSaleCount.filter((item) => item.isActive);
  const filterableFoodItems = allFoodItemsWithSaleCount.filter(
    (item) => item._count.sales > 0
  );

  const totalPages = Math.max(1, Math.ceil(salesCount / PAGE_SIZE));

  function computeLeftoverAndTotal(sale: (typeof sales)[number]) {
    const leftover = sale.quantityMade - sale.quantity;
    const totalAmount = sale.quantity * toNumber(sale.unitPrice.toString());
    return { leftover, totalAmount };
  }

  const total = sales.reduce(
    (sum, sale) => sum + computeLeftoverAndTotal(sale).totalAmount,
    0
  );
  // Only rows whose cost is known (the rest show "—").
  const netTotal = sales.reduce((sum, sale) => {
    const { netIncome } = costOf(sale, computeLeftoverAndTotal(sale).totalAmount);
    return netIncome === null ? sum : sum + netIncome;
  }, 0);

  // Lets the Sales form prefill "Tubs made" with the regular-price row's
  // leftover the moment "Sale" is checked for that food item/date, instead
  // of the leftover having to be looked up and typed in by hand.
  const leftoverByKey: Record<string, number> = {};
  for (const sale of sales) {
    if (sale.isSale) continue;
    const key = `${utcDateKey(sale.date)}_${sale.foodItemId}`;
    leftoverByKey[key] = sale.quantityMade - sale.quantity;
  }

  const groups: {
    key: string;
    label: string;
    items: typeof sales;
    subtotal: number;
  }[] = [];
  for (const sale of sales) {
    const key = utcDateKey(sale.date);
    const amount = computeLeftoverAndTotal(sale).totalAmount;
    const currentGroup = groups[groups.length - 1];
    if (currentGroup && currentGroup.key === key) {
      currentGroup.items.push(sale);
      currentGroup.subtotal += amount;
    } else {
      groups.push({
        key,
        label: formatGroupDate(sale.date),
        items: [sale],
        subtotal: amount,
      });
    }
  }

  const hasNegativeLeftover = groups.some((group) =>
    group.items.some((sale) => computeLeftoverAndTotal(sale).leftover < 0)
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-brand-brown">Sales</h1>
        <p className="mt-1 text-sm text-brand-brown-light">
          Record each sale for a food item.
        </p>
      </div>

      {hasNegativeLeftover && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
          ⚠ Some rows below (marked in red) show more sold than made — that
          happens once orders for an item pass its recorded &quot;Tubs
          made,&quot; and isn&apos;t itself an error. Edit that row and
          update Tubs made once you know the real total made for the day.
        </p>
      )}

      {ricePurchaseIsStale && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
          The last rice purchase on the Expenses page is from {formatRangeDate(new Date(lastRicePurchase!))}.
          Rice&apos;s cost in Net income is estimated (“est.”) until newer purchases are logged — add
          them on Expenses as “Bigas” or “Rice”.
        </p>
      )}

      <FilterForm suppressHydrationWarning className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-medium text-brand-brown-light">
            Search
          </label>
          <input suppressHydrationWarning
            name="search"
            type="text"
            placeholder="Food item"
            defaultValue={search ?? ""}
            className="mt-1 rounded-md border border-brand-tan px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-brand-brown-light">
            From
          </label>
          <input suppressHydrationWarning
            name="from"
            type="date"
            defaultValue={utcDateKey(fromDate)}
            className="mt-1 rounded-md border border-brand-tan px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-brand-brown-light">
            To
          </label>
          <input suppressHydrationWarning
            name="to"
            type="date"
            defaultValue={utcDateKey(toDate)}
            className="mt-1 rounded-md border border-brand-tan px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-brand-brown-light">
            Food item
          </label>
          <select suppressHydrationWarning
            name="foodItemId"
            defaultValue={foodItemIdFilter ?? "All"}
            className="mt-1 rounded-md border border-brand-tan px-3 py-2 text-sm"
          >
            <option value="All">All</option>
            {filterableFoodItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <SubmitButton
          pendingText="Applying…"
          className="rounded-md bg-brand-red px-4 py-2 text-sm font-medium text-white hover:bg-brand-red-dark"
        >
          Apply
        </SubmitButton>
        <Link
          href="/sales"
          className="rounded-md border border-brand-tan px-4 py-2 text-sm font-medium text-brand-brown hover:bg-brand-cream"
        >
          Reset
        </Link>
        <Link
          href={`/sales?from=${toDateInputValue(new Date())}&to=${toDateInputValue(new Date())}`}
          className="rounded-md border border-brand-tan px-4 py-2 text-sm font-medium text-brand-brown hover:bg-brand-cream"
        >
          Today
        </Link>
      </FilterForm>

      <SalesSection
        action={upsertSale}
        menuByDate={menuByDate}
        leftoverByKey={leftoverByKey}
        allFoodItems={foodItems.map((item) => ({
          id: item.id,
          name: item.name,
          sellingPrice: item.sellingPrice.toString(),
        }))}
        defaultDate={toDateInputValue(new Date())}
        groups={groups.map((group) => ({
          ...group,
          items: group.items.map((sale) => {
            const { leftover, totalAmount } = computeLeftoverAndTotal(sale);
            return {
              ...costOf(sale, totalAmount),
              id: sale.id,
              foodItemId: sale.foodItemId,
              quantityMade: sale.quantityMade,
              quantity: sale.quantity,
              leftover,
              unitPrice: sale.unitPrice.toString(),
              totalAmount: totalAmount.toString(),
              isSale: sale.isSale,
              foodItemName: sale.foodItem.name,
              foodItemCategory: sale.foodItem.category,
              date: utcDateKey(sale.date),
            };
          }),
        }))}
        deleteAction={deleteSale}
        bulkDeleteAction={deleteSales}
        totalLabel={`Total (${formatRangeDate(fromDate)} – ${formatRangeDate(toDate)})`}
        total={total}
        netTotal={netTotal}
        emptyMessage={
          search || foodItemIdFilter
            ? "No sales match this filter."
            : "No sales recorded in this period."
        }
        pagination={
          <Pagination
            page={page}
            totalPages={totalPages}
            buildHref={(p) => {
              const params = new URLSearchParams({
                from: utcDateKey(fromDate),
                to: utcDateKey(toDate),
                page: String(p),
              });
              if (search) params.set("search", search);
              if (foodItemIdFilter) params.set("foodItemId", foodItemIdFilter);
              return `/sales?${params.toString()}`;
            }}
          />
        }
      />
    </div>
  );
}
