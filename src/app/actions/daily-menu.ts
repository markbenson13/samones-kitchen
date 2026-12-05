"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { parseDateInput } from "@/lib/date";
import { revalidatePath } from "next/cache";

async function requireAdmin() {
  const session = await auth();
  if (!session) throw new Error("Unauthorized");
}

function revalidateMenuConsumers() {
  revalidatePath("/orders");
  revalidatePath("/sales");
  // Market Costs' "For dish" picker lists the day's menu.
  revalidatePath("/market-costs");
}

export async function addToDailyMenu(formData: FormData) {
  await requireAdmin();

  const name = String(formData.get("name") ?? "").trim();
  const dateStr = String(formData.get("date") ?? "");

  if (!name) throw new Error("Dish name is required");

  const date = parseDateInput(dateStr);

  // The first dish added to an empty day (e.g. from Market Costs, planning a
  // future day before Orders has seeded it) also puts the default Rice on
  // that day's menu, same as Orders does — so Rice is never forgotten. Only
  // for an empty day, so deliberately removing Rice from a day still sticks.
  const dayWasEmpty = (await prisma.dailyMenu.count({ where: { date } })) === 0;

  // Reuse an existing food item by name (case-insensitive), or quick-create
  // one with placeholder pricing — the point is adding to the menu shouldn't
  // require setting up cost/selling price first. Fix those up later on the
  // Food Items page.
  let foodItem = await prisma.foodItem.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
  });
  let isNewFoodItem = false;
  if (!foodItem) {
    foodItem = await prisma.foodItem.create({
      data: { name, costPrice: 0, sellingPrice: 0 },
    });
    isNewFoodItem = true;
  }

  await prisma.dailyMenu.upsert({
    where: { date_foodItemId: { date, foodItemId: foodItem.id } },
    create: { date, foodItemId: foodItem.id },
    update: {},
  });
  if (dayWasEmpty) await addDefaultMenuItem(date);

  revalidateMenuConsumers();
  // Only quick-creating a brand-new food item actually changes what /food-items
  // shows — reusing an existing one (the common case) doesn't, so that page
  // doesn't need to re-render on every menu addition.
  if (isNewFoodItem) revalidatePath("/food-items");
}

const DEFAULT_MENU_ITEM_NAME = "Rice";

// Seeds "Rice" onto a day's menu the first time that day is touched, so the
// admin doesn't have to re-add it by hand every single day. Only called by
// the Orders page, and only once its own already-fetched DailyMenu window
// shows nothing for that day yet — deliberately not re-checking here, so a
// day that already has a menu (the common case after day one) costs zero
// extra round trips. Deliberately removing Rice for one day sticks (this is
// never called again for a day with anything already on its menu). Returns
// the created row so the caller can reflect it immediately without a second
// fetch.
export async function ensureDefaultMenuForDate(date: Date) {
  await requireAdmin();
  return addDefaultMenuItem(date);
}

// Not exported: a "use server" file's exports are callable from the client,
// and this skips the admin check (its callers have already done it).
async function addDefaultMenuItem(date: Date) {
  let foodItem = await prisma.foodItem.findFirst({
    where: { name: { equals: DEFAULT_MENU_ITEM_NAME, mode: "insensitive" } },
  });
  if (!foodItem) {
    foodItem = await prisma.foodItem.create({
      data: { name: DEFAULT_MENU_ITEM_NAME, costPrice: 0, sellingPrice: 0 },
    });
  }

  const entry = await prisma.dailyMenu.upsert({
    where: { date_foodItemId: { date, foodItemId: foodItem.id } },
    create: { date, foodItemId: foodItem.id },
    update: {},
  });

  return {
    dailyMenuId: entry.id,
    foodItem: {
      id: foodItem.id,
      name: foodItem.name,
      sellingPrice: foodItem.sellingPrice.toString(),
      category: foodItem.category,
    },
  };
}

export async function removeFromDailyMenu(id: string) {
  await requireAdmin();
  await prisma.dailyMenu.delete({ where: { id } });
  revalidateMenuConsumers();
}
