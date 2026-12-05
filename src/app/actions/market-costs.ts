"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { parseDateInput, utcDateKey } from "@/lib/date";
import { scanMarketListPhoto } from "@/lib/gemini-scan";
import {
  EXPENSE_CATEGORY,
  EXPENSE_DISH,
  SHARED_DISH,
  dishToColumns,
  toSentenceCase,
  type MarketListRow,
} from "@/lib/market-list";
import { datedParts, isAddOnOrSaleCopy } from "@/lib/trip-dishes";
import { getSaleOnlyDishesByDate } from "@/lib/sale-only-dishes";
import { withoutDuplicateExpenses } from "@/lib/expense-duplicates";
import { revalidatePath } from "next/cache";

// Keep in sync with experimental.serverActions.bodySizeLimit in
// next.config.ts. The browser shrinks photos first, so they're normally far
// smaller than this.
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

async function requireAdmin() {
  const session = await auth();
  if (!session) throw new Error("Unauthorized");
}

function revalidateCostPages() {
  revalidatePath("/market-costs");
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}

type SubmittedDish = { dish: string; sharedWith: string[] };

// Expenses already saved on these days (any category), to avoid adding the
// same purchase twice — e.g. the same list saved again, or the item already
// typed on the Expenses page.
async function existingExpensesOn(date: Date) {
  const rows = await prisma.expense.findMany({
    where: { date },
    select: { description: true, amount: true, date: true },
  });
  return rows.map((row) => ({
    description: row.description,
    amount: Number(row.amount),
    date: utcDateKey(row.date),
  }));
}

// Turns submitted dish values ("" / "shared" + its dishes / FoodItem id) into
// MarketCost columns, rejecting an id that isn't a real food item.
async function resolveDishes(submitted: SubmittedDish[]) {
  const ids = new Set<string>();
  for (const { dish, sharedWith } of submitted) {
    if (dish === SHARED_DISH) sharedWith.forEach((id) => ids.add(id));
    else if (dish && dish !== EXPENSE_DISH) ids.add(dish);
  }
  if (ids.size > 0) {
    const found = await prisma.foodItem.count({ where: { id: { in: [...ids] } } });
    if (found !== ids.size) throw new Error("One of the selected dishes was not found");
  }
  return submitted.map(({ dish, sharedWith }) => dishToColumns(dish, sharedWith));
}

function submittedDish(formData: FormData, suffix = ""): SubmittedDish {
  return {
    dish: String(formData.get(`dish${suffix}`) ?? ""),
    sharedWith: formData.getAll(`shared${suffix}`).map(String).filter(Boolean),
  };
}

// Edits one existing market cost. Choosing "→ Expenses" moves it: the cost is
// re-created on the Expenses page (Market supplies) and removed from here.
export async function upsertMarketCost(formData: FormData) {
  await requireAdmin();

  const id = String(formData.get("id") ?? "").trim() || null;
  // Sentence-cased on save so "LIEMPO" / "liempo" are stored consistently.
  const description = toSentenceCase(String(formData.get("description") ?? ""));
  const amount = Number(formData.get("amount"));
  const dateStr = String(formData.get("date") ?? "");

  if (!description) throw new Error("Description is required");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Invalid amount");

  const date = parseDateInput(dateStr);
  const submitted = submittedDish(formData);

  if (submitted.dish === EXPENSE_DISH) {
    // Already on the Expenses page (same day, amount and item)? Then just
    // remove it from here instead of adding it a second time.
    const { kept } = withoutDuplicateExpenses(
      [{ description, amount, date: utcDateKey(date) }],
      await existingExpensesOn(date)
    );
    await prisma.$transaction([
      ...(kept.length > 0
        ? [prisma.expense.create({ data: { description, amount, date, category: EXPENSE_CATEGORY } })]
        : []),
      ...(id ? [prisma.marketCost.delete({ where: { id } })] : []),
    ]);
  } else {
    const [dish] = await resolveDishes([submitted]);
    const data = { description, amount, date, ...dish };
    if (id) {
      await prisma.marketCost.update({ where: { id }, data });
    } else {
      await prisma.marketCost.create({ data });
    }
  }

  revalidateCostPages();
}

// The form's { dishId: "YYYY-MM-DD" } map of each dish's menu day. Anything
// malformed is ignored (those items fall back to the trip date).
function parseDishDates(raw: FormDataEntryValue | null): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(String(raw ?? "{}"));
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] =>
          typeof entry[1] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entry[1])
      )
    );
  } catch {
    return {};
  }
}

// Logs several items from one market trip in a single submission — the
// form sends them as indexed fields (description_0, amount_0, dish_0,
// shared_0 …). Each item is saved on the day its dish is on the menu (a
// shared item split across its dishes' days becomes one part per day); rows
// marked "→ Expenses" are created on the Expenses page (category Market
// supplies) on the trip date, in the same transaction.
export async function createMarketCosts(formData: FormData) {
  await requireAdmin();

  const dateStr = String(formData.get("date") ?? "");
  const date = parseDateInput(dateStr);
  const tripDate = utcDateKey(date);
  const dishDates = parseDishDates(formData.get("dishDates"));
  const rowCount = Number(formData.get("rowCount") ?? "0");

  const items: { description: string; amount: number; submitted: SubmittedDish }[] = [];
  for (let i = 0; i < rowCount; i++) {
    const description = toSentenceCase(String(formData.get(`description_${i}`) ?? ""));
    // A blank trailing row (e.g. the admin added one more slot than they
    // filled in) is silently skipped rather than failing the whole batch.
    if (!description) continue;
    const amount = Number(formData.get(`amount_${i}`));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error(`Invalid amount for "${description}"`);
    }
    items.push({ description, amount, submitted: submittedDish(formData, `_${i}`) });
  }
  if (items.length === 0) throw new Error("Add at least one item");

  // Expenses: skip any already on the Expenses page for the trip date (same
  // amount and item), and repeats within this list.
  const { kept: expenses, duplicates: skippedExpenses } = withoutDuplicateExpenses(
    items
      .filter((item) => item.submitted.dish === EXPENSE_DISH)
      .map((item) => ({ ...item, date: tripDate })),
    await existingExpensesOn(date)
  );
  const costs = items.filter((item) => item.submitted.dish !== EXPENSE_DISH);
  const dishes = await resolveDishes(costs.map((item) => item.submitted));

  const costRows = costs.flatMap(({ description, amount }, i) => {
    const columns = dishes[i];
    // Untagged, or Shared with no dishes ticked: the trip date.
    const dishIds = columns.isShared ? columns.sharedFoodItemIds : columns.foodItemId ? [columns.foodItemId] : [];
    return datedParts(amount, dishIds, dishDates, tripDate).map((part) => ({
      description,
      amount: part.amount,
      date: parseDateInput(part.date),
      ...(columns.isShared && part.dishIds.length > 0
        ? { ...columns, sharedFoodItemIds: part.dishIds }
        : columns),
    }));
  });

  await prisma.$transaction([
    prisma.marketCost.createMany({ data: costRows }),
    prisma.expense.createMany({
      data: expenses.map(({ description, amount }) => ({
        description,
        amount,
        date,
        category: EXPENSE_CATEGORY,
      })),
    }),
  ]);

  revalidateCostPages();
  return {
    marketCosts: costs.length,
    expenses: expenses.length,
    expensesSkipped: skippedExpenses.length,
  };
}

// Reads a photo of a market list into rows for the add form. Saves nothing:
// the admin reviews the rows and submits them through createMarketCosts.
// When the days the trip buys for have daily menus, Gemini also guesses which
// of those dishes each item is for: one dish (FoodItem id), several (Shared
// across them), or Expenses (rice, utensils, ingredients for stock-tracked
// desserts). The form's memory of past tags takes priority over the guess.
export async function scanMarketList(formData: FormData): Promise<MarketListRow[]> {
  await requireAdmin();
  const dates = formData
    .getAll("dates")
    .map(String)
    .filter(Boolean)
    .slice(0, 7)
    .map(parseDateInput);
  const [menuEntries, saleOnlyByDate, stockTracked] = await Promise.all([
    dates.length
      ? prisma.dailyMenu.findMany({
          where: { date: { in: dates } },
          select: { date: true, foodItem: { select: { id: true, name: true } } },
        })
      : Promise.resolve([]),
    dates.length ? getSaleOnlyDishesByDate({ in: dates }) : Promise.resolve({} as Record<string, string[]>),
    prisma.inventory.findMany({ select: { foodItemId: true, foodItem: { select: { name: true } } } }),
  ]);
  const stockTrackedIds = new Set(stockTracked.map((item) => item.foodItemId));

  // Same rules as the picker: a dish once even if on several days; no
  // add-ons, sale copies, stock-tracked desserts, or a day's Sale leftovers.
  const cooked = menuEntries.filter(
    (m) => !saleOnlyByDate[utcDateKey(m.date)]?.includes(m.foodItem.id)
  );
  const menu = [...new Map(cooked.map((m) => [m.foodItem.id, m.foodItem])).values()].filter(
    (dish) => !stockTrackedIds.has(dish.id) && !isAddOnOrSaleCopy(dish.name)
  );
  const dishIdByName = new Map(menu.map((dish) => [dish.name.toLowerCase(), dish.id]));

  const photo = formData.get("photo");
  if (!(photo instanceof File) || photo.size === 0) throw new Error("Choose a photo of the list");
  if (photo.size > MAX_PHOTO_BYTES) throw new Error("That photo is too large — try a smaller one");
  const mimeType = photo.type || "image/jpeg";
  if (!PHOTO_TYPES.includes(mimeType)) throw new Error("That file isn't a supported photo");
  const rows = await scanMarketListPhoto(
    new Uint8Array(await photo.arrayBuffer()),
    mimeType,
    menu.map((dish) => dish.name),
    stockTracked.map((item) => item.foodItem.name)
  );

  return rows.map(({ guessedDishes = [], ...row }) => {
    if (guessedDishes.some((name) => name.trim().toLowerCase() === "expenses")) {
      return { ...row, dish: EXPENSE_DISH, sharedWith: [] };
    }
    const ids = [
      ...new Set(
        guessedDishes
          .map((name) => dishIdByName.get(name.trim().toLowerCase()))
          .filter((id): id is string => !!id)
      ),
    ];
    if (ids.length === 1) return { ...row, dish: ids[0], sharedWith: [] };
    if (ids.length > 1) return { ...row, dish: SHARED_DISH, sharedWith: ids };
    return { ...row, dish: "", sharedWith: [] };
  });
}

export async function deleteMarketCost(id: string) {
  await requireAdmin();
  await prisma.marketCost.delete({ where: { id } });
  revalidateCostPages();
}

export async function deleteMarketCosts(ids: string[]) {
  await requireAdmin();
  if (ids.length === 0) return;
  await prisma.marketCost.deleteMany({ where: { id: { in: ids } } });
  revalidateCostPages();
}
