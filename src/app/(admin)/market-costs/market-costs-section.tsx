"use client";

import { useState, type ReactNode } from "react";
import { CollapsibleSection } from "@/components/collapsible-section";
import { MarketCostForm, type EditingCost } from "./market-cost-form";
import { MarketCostsTable } from "./market-costs-table";
import type { MarketListRow } from "@/lib/market-list";
import type { DishOption } from "./dish-picker";
import type { DayMenuItem } from "./day-menu-step";
import type { DishMemoryEntry } from "@/lib/dish-memory";

type CostRow = {
  id: string;
  description: string;
  amount: string;
  date: string;
  dish: string;
  dishName: string | null;
  sharedWith: string[];
  sharedNames: string[];
};

type Group = { key: string; label: string; items: CostRow[]; subtotal: number };

export function MarketCostsSection({
  action,
  createAction,
  scanAction,
  scanEnabled,
  defaultDate,
  menuByDate,
  allDishes,
  dishMemory,
  addMenuAction,
  removeMenuAction,
  groups,
  deleteAction,
  bulkDeleteAction,
  totalLabel,
  total,
  emptyMessage = "No market costs logged in this period.",
  pagination,
}: {
  action: (formData: FormData) => void | Promise<void>;
  createAction: (formData: FormData) => Promise<{ marketCosts: number; expenses: number; expensesSkipped: number }>;
  scanAction: (formData: FormData) => Promise<MarketListRow[]>;
  scanEnabled: boolean;
  defaultDate: string;
  menuByDate: Record<string, DayMenuItem[]>;
  allDishes: DishOption[];
  dishMemory: Record<string, DishMemoryEntry>;
  addMenuAction: (formData: FormData) => void | Promise<void>;
  removeMenuAction: (dailyMenuId: string) => void | Promise<void>;
  groups: Group[];
  deleteAction: (id: string) => void | Promise<void>;
  bulkDeleteAction: (ids: string[]) => void | Promise<void>;
  totalLabel: string;
  total: number;
  emptyMessage?: string;
  pagination?: ReactNode;
}) {
  const [editingCost, setEditingCost] = useState<EditingCost | null>(null);
  // Collapsed by default — declutters the page for the routine case of
  // browsing/correcting past entries, and expands automatically the moment
  // an edit is requested.
  const [formOpen, setFormOpen] = useState(false);

  function handleOpenChange(open: boolean) {
    setFormOpen(open);
    if (!open) setEditingCost(null);
  }

  return (
    <>
      <CollapsibleSection
        title={editingCost ? "Edit cost" : "Add costs"}
        defaultOpen={false}
        open={editingCost !== null || formOpen}
        onOpenChange={handleOpenChange}
      >
        <MarketCostForm
          action={action}
          createAction={createAction}
          scanAction={scanAction}
          scanEnabled={scanEnabled}
          defaultDate={defaultDate}
          menuByDate={menuByDate}
          allDishes={allDishes}
          dishMemory={dishMemory}
          addMenuAction={addMenuAction}
          removeMenuAction={removeMenuAction}
          editingCost={editingCost}
          onCancelEdit={() => handleOpenChange(false)}
        />
      </CollapsibleSection>

      <section className="overflow-hidden rounded-xl border border-brand-tan bg-white shadow-sm">
        {groups.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-brand-brown-light">
            {emptyMessage}
          </p>
        ) : (
          <MarketCostsTable
            groups={groups}
            deleteAction={deleteAction}
            bulkDeleteAction={bulkDeleteAction}
            totalLabel={totalLabel}
            total={total}
            onEdit={(cost) => {
              setEditingCost({
                id: cost.id,
                description: cost.description,
                amount: cost.amount,
                date: cost.date,
                dish: cost.dish,
                dishName: cost.dishName,
                sharedWith: cost.sharedWith,
              });
              setFormOpen(true);
            }}
          />
        )}
        {pagination}
      </section>
    </>
  );
}
