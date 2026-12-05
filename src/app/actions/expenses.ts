"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { formatRangeDate, parseDateInput, utcDateKey } from "@/lib/date";
import { formatMoney } from "@/lib/money";
import { EXPENSE_CATEGORY } from "@/lib/market-list";
import { isSameExpense } from "@/lib/expense-duplicates";
import { revalidatePath } from "next/cache";
import { EXPENSE_CATEGORIES } from "@/lib/expense-categories";

async function requireAdmin() {
  const session = await auth();
  if (!session) throw new Error("Unauthorized");
}

export async function upsertExpense(formData: FormData) {
  await requireAdmin();

  const id = String(formData.get("id") ?? "").trim() || null;
  const description = String(formData.get("description") ?? "").trim();
  const amount = Number(formData.get("amount"));
  const dateStr = String(formData.get("date") ?? "");
  const category = String(formData.get("category") ?? "");

  if (!description) throw new Error("Description is required");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Invalid amount");
  if (!EXPENSE_CATEGORIES.includes(category as (typeof EXPENSE_CATEGORIES)[number])) {
    throw new Error("Invalid category");
  }

  const date = parseDateInput(dateStr);
  const data = { description, amount, date, category };

  if (id) {
    await prisma.expense.update({ where: { id }, data });
  } else {
    // Rice, utensils and dessert ingredients are usually added automatically
    // from Market Costs ("Market supplies") — refuse a hand-typed copy of the
    // same purchase (same day, amount and item) instead of counting it twice.
    const fromMarket = await prisma.expense.findMany({
      where: { date, category: EXPENSE_CATEGORY },
      select: { description: true, amount: true, date: true },
    });
    const duplicate = fromMarket.find((existing) =>
      isSameExpense(
        { description, amount, date: utcDateKey(date) },
        { description: existing.description, amount: Number(existing.amount), date: utcDateKey(existing.date) }
      )
    );
    if (duplicate) {
      throw new Error(
        `Already added from Market Costs: "${duplicate.description}" ${formatMoney(Number(duplicate.amount))} on ${formatRangeDate(date)}.`
      );
    }
    await prisma.expense.create({ data });
  }

  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}

export async function deleteExpense(id: string) {
  await requireAdmin();
  await prisma.expense.delete({ where: { id } });
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}

export async function deleteExpenses(ids: string[]) {
  await requireAdmin();
  if (ids.length === 0) return;
  await prisma.expense.deleteMany({ where: { id: { in: ids } } });
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}

export async function bulkUpdateExpenseCategory(ids: string[], category: string) {
  await requireAdmin();
  if (ids.length === 0) return;
  if (!EXPENSE_CATEGORIES.includes(category as (typeof EXPENSE_CATEGORIES)[number])) {
    throw new Error("Invalid category");
  }
  await prisma.expense.updateMany({ where: { id: { in: ids } }, data: { category } });
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}
