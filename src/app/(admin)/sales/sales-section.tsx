"use client";

import { useState, type ReactNode } from "react";
import { CollapsibleSection } from "@/components/collapsible-section";
import { SaleForm, type EditingSale } from "./sale-form";
import { SalesTable } from "./sales-table";

type FoodItemOption = { id: string; name: string; sellingPrice: string };

type SaleRow = {
  id: string;
  foodItemId: string;
  quantityMade: number;
  quantity: number;
  leftover: number;
  unitPrice: string;
  totalAmount: string;
  isSale: boolean;
  foodItemName: string;
  foodItemCategory: string | null;
  date: string;
  cost: number | null;
  netIncome: number | null;
  costEstimated: boolean;
};

type Group = { key: string; label: string; items: SaleRow[]; subtotal: number };

export function SalesSection({
  action,
  menuByDate,
  allFoodItems,
  defaultDate,
  leftoverByKey,
  groups,
  deleteAction,
  bulkDeleteAction,
  totalLabel,
  total,
  netTotal,
  lastRicePurchase,
  emptyMessage = "No sales recorded yet.",
  pagination,
}: {
  action: (formData: FormData) => void | Promise<void>;
  menuByDate: Record<string, FoodItemOption[]>;
  allFoodItems: FoodItemOption[];
  defaultDate: string;
  leftoverByKey: Record<string, number>;
  groups: Group[];
  deleteAction: (id: string) => void | Promise<void>;
  bulkDeleteAction: (ids: string[]) => void | Promise<void>;
  totalLabel: string;
  total: number;
  netTotal: number;
  lastRicePurchase: string | null;
  emptyMessage?: string;
  pagination?: ReactNode;
}) {
  const [editingSale, setEditingSale] = useState<EditingSale | null>(null);
  // Collapsed by default (most Sales rows now auto-populate from Orders, so
  // this form is mostly used for occasional corrections) — but forced open
  // the moment an edit is requested, and collapsing it while editing cancels
  // that edit rather than just hiding it.
  const [formOpen, setFormOpen] = useState(false);

  function handleOpenChange(open: boolean) {
    setFormOpen(open);
    if (!open) setEditingSale(null);
  }

  return (
    <>
      <CollapsibleSection
        title={editingSale ? "Edit sale" : "Record sale"}
        defaultOpen={false}
        open={editingSale !== null || formOpen}
        onOpenChange={handleOpenChange}
      >
        {allFoodItems.length === 0 ? (
          <p className="text-sm text-brand-brown-light">
            Add an active food item first before recording a sale.
          </p>
        ) : (
          <>
            <p className="text-xs text-brand-brown-light">
              Check &quot;Sale&quot; and lower the unit price to record
              leftover stock sold off at a discount — it&apos;s fine to add
              a second, sale-priced entry for an item already recorded
              today.
            </p>
            <SaleForm
              action={action}
              menuByDate={menuByDate}
              allFoodItems={allFoodItems}
              defaultDate={defaultDate}
              leftoverByKey={leftoverByKey}
              editingSale={editingSale}
              onCancelEdit={() => handleOpenChange(false)}
            />
          </>
        )}
      </CollapsibleSection>

      <section className="overflow-hidden rounded-xl border border-brand-tan bg-white shadow-sm">
        {groups.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-brand-brown-light">
            {emptyMessage}
          </p>
        ) : (
          <SalesTable
            groups={groups}
            deleteAction={deleteAction}
            bulkDeleteAction={bulkDeleteAction}
            totalLabel={totalLabel}
            total={total}
            netTotal={netTotal}
            lastRicePurchase={lastRicePurchase}
            onEdit={(sale) => {
              setEditingSale({
                id: sale.id,
                foodItemId: sale.foodItemId,
                quantityMade: sale.quantityMade,
                quantity: sale.quantity,
                unitPrice: sale.unitPrice,
                isSale: sale.isSale,
                date: sale.date,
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
