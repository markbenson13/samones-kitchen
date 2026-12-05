import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/money";
import {
  toDateInputValue,
  utcDateKey,
  formatGroupDate,
  formatRangeDate,
} from "@/lib/date";
import {
  upsertMarketCost,
  createMarketCosts,
  scanMarketList,
  deleteMarketCost,
  deleteMarketCosts,
} from "@/app/actions/market-costs";
import { SubmitButton } from "@/components/submit-button";
import { Pagination } from "@/components/pagination";
import { FilterForm } from "@/components/filter-form";
import { isGeminiScanEnabled } from "@/lib/gemini-scan";
import { dailyMenuDateWindow } from "@/lib/daily-menu";
import { sortByMenuOrder } from "@/lib/menu-order";
import { addToDailyMenu, removeFromDailyMenu } from "@/app/actions/daily-menu";
import type { DayMenuItem } from "./day-menu-step";
import { columnsToDish, EXPENSE_CATEGORY } from "@/lib/market-list";
import { isExcludedFromMarketCosts } from "@/lib/trip-dishes";
import { buildDishMemory, type MemoryRecord } from "@/lib/dish-memory";
import { getSaleOnlyDishesByDate } from "@/lib/sale-only-dishes";
import { MarketCostsSection } from "./market-costs-section";

const DEFAULT_RANGE_DAYS = 30;
const PAGE_SIZE = 25;

export default async function MarketCostsPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    page?: string;
    search?: string;
  }>;
}) {
  const {
    from: fromParam,
    to: toParam,
    page: pageParam,
    search: searchParam,
  } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);
  const search = searchParam?.trim() || undefined;

  // Local calendar date (matching toDateInputValue's own convention below),
  // not a bare UTC-midnight snap — those two disagree for up to a day
  // depending on server timezone (e.g. UTC+8 machines cross into "tomorrow"
  // locally 8 hours before UTC does), which silently excluded today's own
  // freshly-added rows from the default range below.
  const today = new Date(toDateInputValue(new Date()));
  const defaultFrom = new Date(today);
  defaultFrom.setUTCDate(defaultFrom.getUTCDate() - (DEFAULT_RANGE_DAYS - 1));

  const fromDate = fromParam ? new Date(fromParam) : defaultFrom;
  const toDate = toParam ? new Date(toParam) : today;
  // `lt` the day after `to` so the whole `to` day (stored at UTC midnight) is included.
  const toDateExclusive = new Date(toDate);
  toDateExclusive.setUTCDate(toDateExclusive.getUTCDate() + 1);

  const where = {
    date: { gte: fromDate, lt: toDateExclusive },
    ...(search
      ? { description: { contains: search, mode: "insensitive" as const } }
      : {}),
  };

  const [
    marketCosts,
    totalAgg,
    menuEntries,
    foodItems,
    stockTracked,
    recentTagged,
    recentExpenses,
    saleOnlyByDate,
  ] = await Promise.all([
    prisma.marketCost.findMany({
      where,
      orderBy: { date: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { foodItem: { select: { name: true } } },
    }),
    // _count and _sum together in one call instead of a separate count() +
    // aggregate() round trip — same data, half the queries.
    prisma.marketCost.aggregate({ where, _count: true, _sum: { amount: true } }),
    // Each day's menu, for the "For dish" picker (the dishes cooked that
    // day) and the form's "Menu for this day" step.
    prisma.dailyMenu.findMany({
      where: { date: dailyMenuDateWindow() },
      select: {
        id: true,
        date: true,
        foodItem: { select: { id: true, name: true, category: true } },
      },
    }),
    // Every food item: names for shared splits, and (active ones) the
    // fallback picker list for days with no menu set.
    prisma.foodItem.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, isActive: true },
    }),
    // Stock-tracked items (Inventory page, e.g. the grahams): never dishes
    // here — their ingredients go to Expenses.
    prisma.inventory.findMany({ select: { foodItemId: true } }),
    // Memory: what each ingredient was bought for on past trips, so the form
    // fills "For dish" by itself. Bounded: recent history is what matters.
    prisma.marketCost.findMany({
      where: { OR: [{ foodItemId: { not: null } }, { isShared: true }] },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 1000,
      select: {
        description: true,
        foodItemId: true,
        isShared: true,
        sharedFoodItemIds: true,
        date: true,
        createdAt: true,
      },
    }),
    // …and which ones were sent to Expenses (Market supplies).
    prisma.expense.findMany({
      where: { category: EXPENSE_CATEGORY },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 500,
      select: { description: true, date: true, createdAt: true },
    }),
    // Dishes sold only at the Sale price on a day (leftovers cooked earlier).
    getSaleOnlyDishesByDate(dailyMenuDateWindow()),
  ]);

  const stockTrackedIds = new Set(stockTracked.map((item) => item.foodItemId));
  // Not dishes for Market Costs: Rice, Utensils, sale copies, stock-tracked
  // desserts. Hidden from the menu chips and the "For dish" choices alike.
  const isMarketDish = (dish: { id: string; name: string }) =>
    !isExcludedFromMarketCosts({ name: dish.name, inventoryTracked: stockTrackedIds.has(dish.id) });
  const nameById = new Map(foodItems.map((item) => [item.id, item.name]));

  const menuEntriesByDate: Record<string, (DayMenuItem & { category: string | null })[]> = {};
  for (const entry of menuEntries) {
    const dateKey = utcDateKey(entry.date);
    if (!isMarketDish(entry.foodItem)) continue;
    // A dish that was only sold as Sale that day (e.g. Batchoy cooked Dec 2,
    // leftovers sold Dec 3) isn't shown on that day here: its ingredients
    // belong to the day it was cooked. It stays on the real menu for Orders.
    if (saleOnlyByDate[dateKey]?.includes(entry.foodItem.id)) continue;
    (menuEntriesByDate[dateKey] ??= []).push({
      id: entry.foodItem.id,
      name: entry.foodItem.name,
      category: entry.foodItem.category,
      dailyMenuId: entry.id,
    });
  }
  const menuByDate: Record<string, DayMenuItem[]> = Object.fromEntries(
    Object.entries(menuEntriesByDate).map(([key, items]) => [
      key,
      sortByMenuOrder(items).map(({ id, name, dailyMenuId }) => ({ id, name, dailyMenuId })),
    ])
  );
  const memoryRecords: (MemoryRecord & { at: [number, number] })[] = [
    ...recentTagged.map((cost) => ({
      at: [cost.date.getTime(), cost.createdAt.getTime()] as [number, number],
      ...(cost.isShared
        ? { description: cost.description, kind: "shared" as const, dishIds: cost.sharedFoodItemIds }
        : { description: cost.description, kind: "dish" as const, dishIds: [cost.foodItemId!] as [string] }),
    })),
    ...recentExpenses.map((expense) => ({
      at: [expense.date.getTime(), expense.createdAt.getTime()] as [number, number],
      description: expense.description,
      kind: "expense" as const,
    })),
  ];
  // Newest first across both sources.
  memoryRecords.sort((a, b) => b.at[0] - a.at[0] || b.at[1] - a.at[1]);
  const dishMemory = buildDishMemory(memoryRecords);

  const totalCount = totalAgg._count;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const total = toNumber(totalAgg._sum.amount?.toString() ?? "0");

  const groups: {
    key: string;
    label: string;
    items: typeof marketCosts;
    subtotal: number;
  }[] = [];
  for (const cost of marketCosts) {
    const key = utcDateKey(cost.date);
    const amount = toNumber(cost.amount.toString());
    const currentGroup = groups[groups.length - 1];
    if (currentGroup && currentGroup.key === key) {
      currentGroup.items.push(cost);
      currentGroup.subtotal += amount;
    } else {
      groups.push({
        key,
        label: formatGroupDate(cost.date),
        items: [cost],
        subtotal: amount,
      });
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-brand-brown">
          Market Costs
        </h1>
        <p className="mt-1 text-sm text-brand-brown-light">
          Log every trip to the market — ingredients, supplies, and other
          expenses.
        </p>
      </div>

      <FilterForm suppressHydrationWarning className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-medium text-brand-brown-light">
            Search
          </label>
          <input suppressHydrationWarning
            name="search"
            type="text"
            placeholder="Description"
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
        <SubmitButton
          pendingText="Applying…"
          className="rounded-md bg-brand-red px-4 py-2 text-sm font-medium text-white hover:bg-brand-red-dark"
        >
          Apply
        </SubmitButton>
        <Link
          href="/market-costs"
          className="rounded-md border border-brand-tan px-4 py-2 text-sm font-medium text-brand-brown hover:bg-brand-cream"
        >
          Reset
        </Link>
      </FilterForm>

      <MarketCostsSection
        action={upsertMarketCost}
        createAction={createMarketCosts}
        scanAction={scanMarketList}
        scanEnabled={isGeminiScanEnabled()}
        defaultDate={toDateInputValue(new Date())}
        menuByDate={menuByDate}
        // Only real dishes: no Rice, Utensils, sale copies or stock-tracked desserts.
        allDishes={foodItems
          .filter((item) => item.isActive && isMarketDish(item))
          .map(({ id, name }) => ({ id, name }))}
        dishMemory={dishMemory}
        addMenuAction={addToDailyMenu}
        removeMenuAction={removeFromDailyMenu}
        groups={groups.map((group) => ({
          ...group,
          items: group.items.map((cost) => ({
            id: cost.id,
            description: cost.description,
            amount: cost.amount.toString(),
            date: utcDateKey(cost.date),
            dish: columnsToDish(cost),
            dishName: cost.isShared ? "Shared" : (cost.foodItem?.name ?? null),
            sharedWith: cost.sharedFoodItemIds,
            sharedNames: cost.sharedFoodItemIds.map((id) => nameById.get(id) ?? "Unknown dish"),
          })),
        }))}
        deleteAction={deleteMarketCost}
        bulkDeleteAction={deleteMarketCosts}
        totalLabel={`Total (${formatRangeDate(fromDate)} – ${formatRangeDate(toDate)})`}
        total={total}
        emptyMessage={
          search
            ? "No market costs match this search."
            : "No market costs logged in this period."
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
              return `/market-costs?${params.toString()}`;
            }}
          />
        }
      />
    </div>
  );
}
