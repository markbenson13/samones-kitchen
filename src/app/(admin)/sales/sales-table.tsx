"use client";

import { useMemo, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { formatMoney, toNumber } from "@/lib/money";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { BulkDeleteBar } from "@/components/bulk-delete-bar";
import { CollapsibleGroup } from "@/components/collapsible-group";
import { useToast, withToast } from "@/components/toast";
import { categoryRank } from "@/lib/menu-order";
import {
  SortableHeader,
  nextSortState,
  compareValues,
  type SortState,
} from "@/components/sortable-header";
import { STICKY_TABLE_WRAPPER, STICKY_THEAD } from "@/components/sticky-table";
import { Tooltip } from "@/components/tooltip";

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
  // Ingredient cost carried by this row (null = unknown, shown as "—") and
  // Total minus that cost. Rice's cost is an estimate on the current bag.
  cost: number | null;
  netIncome: number | null;
  costEstimated: boolean;
};

type Group = {
  key: string;
  label: string;
  items: SaleRow[];
  subtotal: number;
};

type SortKey =
  | "foodItem"
  | "quantityMade"
  | "quantity"
  | "leftover"
  | "unitPrice"
  | "total"
  | "net";

function sortItems(items: SaleRow[], sort: SortState<SortKey>) {
  if (!sort) {
    // Default order: Main Dishes, then Soups, then Sides, then Desserts —
    // not whatever order the rows happened to be created/fetched in.
    return [...items].sort((a, b) => {
      const rankDiff =
        categoryRank(a.foodItemCategory) - categoryRank(b.foodItemCategory);
      return rankDiff !== 0
        ? rankDiff
        : a.foodItemName.localeCompare(b.foodItemName);
    });
  }
  const { key, dir } = sort;
  const sign = dir === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    switch (key) {
      case "foodItem":
        return (
          sign *
          compareValues(
            a.foodItemName.toLowerCase(),
            b.foodItemName.toLowerCase()
          )
        );
      case "quantityMade":
        return sign * compareValues(a.quantityMade, b.quantityMade);
      case "quantity":
        return sign * compareValues(a.quantity, b.quantity);
      case "leftover":
        return sign * compareValues(a.leftover, b.leftover);
      case "unitPrice":
        return sign * compareValues(toNumber(a.unitPrice), toNumber(b.unitPrice));
      case "total":
        return (
          sign * compareValues(toNumber(a.totalAmount), toNumber(b.totalAmount))
        );
      case "net":
        // Unknown net income sorts last either way.
        if (a.netIncome === null || b.netIncome === null) {
          return (a.netIncome === null ? 1 : 0) - (b.netIncome === null ? 1 : 0);
        }
        return sign * compareValues(a.netIncome, b.netIncome);
    }
  });
}

export function SalesTable({
  groups,
  deleteAction,
  bulkDeleteAction,
  onEdit,
  totalLabel,
  total,
  netTotal,
  lastRicePurchase,
}: {
  groups: Group[];
  deleteAction: (id: string) => void | Promise<void>;
  bulkDeleteAction: (ids: string[]) => void | Promise<void>;
  onEdit: (sale: SaleRow) => void;
  totalLabel: string;
  total: number;
  netTotal: number;
  // e.g. "Oct 28, 2026" — shown in the rice "est." tooltip.
  lastRicePurchase: string | null;
}) {
  const [sort, setSort] = useState<SortState<SortKey>>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toast = useToast();

  const sortedGroups = useMemo(
    () => groups.map((group) => ({ ...group, items: sortItems(group.items, sort) })),
    [groups, sort]
  );

  const allIds = useMemo(
    () => sortedGroups.flatMap((group) => group.items.map((item) => item.id)),
    [sortedGroups]
  );

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) =>
      prev.size === allIds.length ? new Set() : new Set(allIds)
    );
  }

  async function handleBulkDelete() {
    const ids = Array.from(selected);
    const ok = await withToast(
      toast,
      () => bulkDeleteAction(ids),
      `${ids.length} sale${ids.length === 1 ? "" : "s"} deleted.`
    );
    if (ok) setSelected(new Set());
  }

  return (
    <>
      <BulkDeleteBar count={selected.size} action={handleBulkDelete} />
      <div className={STICKY_TABLE_WRAPPER}>
      <table className="w-full text-left text-sm">
      <thead className={STICKY_THEAD}>
        <tr>
          <th className="px-4 py-3">
            <input suppressHydrationWarning
              type="checkbox"
              checked={allIds.length > 0 && selected.size === allIds.length}
              onChange={toggleAll}
              className="h-4 w-4 rounded border-brand-tan text-brand-red focus:ring-brand-red"
            />
          </th>
          <SortableHeader
            label="Food item"
            sortKey="foodItem"
            currentSort={sort}
            onSort={(key) => setSort(nextSortState(sort, key))}
          />
          <SortableHeader
            label="Tubs made"
            sortKey="quantityMade"
            currentSort={sort}
            onSort={(key) => setSort(nextSortState(sort, key))}
          />
          <SortableHeader
            label="Sold"
            sortKey="quantity"
            currentSort={sort}
            onSort={(key) => setSort(nextSortState(sort, key))}
          />
          <SortableHeader
            label="Leftover"
            sortKey="leftover"
            currentSort={sort}
            onSort={(key) => setSort(nextSortState(sort, key))}
          />
          <SortableHeader
            label="Unit price"
            sortKey="unitPrice"
            currentSort={sort}
            onSort={(key) => setSort(nextSortState(sort, key))}
          />
          <SortableHeader
            label="Total"
            sortKey="total"
            currentSort={sort}
            onSort={(key) => setSort(nextSortState(sort, key))}
          />
          <th className="px-4 py-3">
            <Tooltip content="Ingredient cost: the dish's tagged market costs that day, or for rice, each bag spread over the servings it covered.">
              Cost
            </Tooltip>
          </th>
          <SortableHeader
            label="Net income"
            sortKey="net"
            currentSort={sort}
            onSort={(key) => setSort(nextSortState(sort, key))}
          />
          <th className="px-4 py-3" />
        </tr>
      </thead>
      {sortedGroups.map((group) => (
        <CollapsibleGroup
          key={group.key}
          label={group.label}
          labelColSpan={6}
          subtotal={formatMoney(group.subtotal)}
          trailingColSpan={3}
        >
          {group.items.map((sale) => {
            return (
              <tr
                key={sale.id}
                className={sale.isSale ? "bg-brand-gold/10" : undefined}
              >
                <td className="px-4 py-3">
                  <input suppressHydrationWarning
                    type="checkbox"
                    checked={selected.has(sale.id)}
                    onChange={() => toggleOne(sale.id)}
                    className="h-4 w-4 rounded border-brand-tan text-brand-red focus:ring-brand-red"
                  />
                </td>
                <td className="px-4 py-3 font-medium text-brand-brown">
                  {sale.foodItemName}
                  {sale.isSale && (
                    <span className="ml-2 rounded-full bg-brand-gold/20 px-2 py-0.5 text-xs font-medium text-brand-red">
                      Sale
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-brand-brown-light">
                  {sale.quantityMade}
                </td>
                <td className="px-4 py-3">{sale.quantity}</td>
                <td
                  className={`px-4 py-3 ${
                    sale.leftover < 0 ? "text-red-600" : "text-brand-brown-light"
                  }`}
                >
                  {sale.leftover < 0 ? (
                    <Tooltip content="Sold more than Tubs made — orders passed the recorded Tubs made. Edit this row and update Tubs made to fix it.">
                      {sale.leftover} ⚠
                    </Tooltip>
                  ) : (
                    sale.leftover
                  )}
                </td>
                <td className="px-4 py-3">{formatMoney(sale.unitPrice)}</td>
                <td className="px-4 py-3">{formatMoney(sale.totalAmount)}</td>
                <td className="px-4 py-3 text-brand-brown-light">
                  {sale.cost === null ? (
                    <Tooltip content="No market costs are tagged to this dish for this day, so its cost (and net income) isn't known.">
                      —
                    </Tooltip>
                  ) : sale.costEstimated ? (
                    <Tooltip
                      content={`Estimated from the previous rice purchase's cost per serving — it becomes exact once the next rice purchase is logged on Expenses (as "Bigas" or "Rice").${
                        lastRicePurchase ? ` Last rice purchase logged: ${lastRicePurchase}.` : ""
                      }`}
                    >
                      {formatMoney(sale.cost)} <span className="text-xs">est.</span>
                    </Tooltip>
                  ) : sale.cost === 0 && sale.isSale ? (
                    <Tooltip content="Leftovers sold at the Sale price — their cost was already counted on the day this dish was cooked.">
                      {formatMoney(sale.cost)} <span className="text-xs">leftover</span>
                    </Tooltip>
                  ) : (
                    formatMoney(sale.cost)
                  )}
                </td>
                <td
                  className={`px-4 py-3 font-medium ${
                    sale.netIncome === null
                      ? "text-brand-brown-light"
                      : sale.netIncome < 0
                        ? "text-red-600"
                        : "text-emerald-700"
                  }`}
                >
                  {sale.netIncome === null ? (
                    <Tooltip content="Unknown — no market costs are tagged to this dish for this day.">—</Tooltip>
                  ) : sale.netIncome < 0 ? (
                    <Tooltip content="The ingredient cost was higher than what this row sold for.">
                      {formatMoney(sale.netIncome)}
                    </Tooltip>
                  ) : (
                    formatMoney(sale.netIncome)
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => onEdit(sale)}
                      aria-label="Edit"
                      title="Edit"
                      className="rounded-md p-1.5 text-brand-brown hover:bg-brand-cream"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <form
                      suppressHydrationWarning
                      action={async () => {
                        await withToast(
                          toast,
                          () => deleteAction(sale.id),
                          `"${sale.foodItemName}" sale record deleted.`
                        );
                      }}
                    >
                      <ConfirmSubmitButton
                        spinnerClassName="h-3 w-3"
                        confirmTitle="Delete this sale?"
                        confirmMessage={`This will permanently delete the sale record for "${sale.foodItemName}". This cannot be undone.`}
                        confirmLabel="Delete"
                        danger
                        aria-label="Delete"
                        title="Delete"
                        className="rounded-md p-1.5 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </ConfirmSubmitButton>
                    </form>
                  </div>
                </td>
              </tr>
            );
          })}
        </CollapsibleGroup>
      ))}
      <tfoot className="border-t-2 border-brand-tan bg-brand-cream">
        <tr>
          <td className="px-4 py-3 font-medium text-brand-brown" colSpan={6}>
            {totalLabel}
          </td>
          <td className="px-4 py-3 font-semibold text-brand-brown">
            {formatMoney(total)}
          </td>
          <td />
          <td className="px-4 py-3 font-semibold text-brand-brown">
            <Tooltip content="Net income of the rows whose cost is known — rows showing “—” aren't included.">
              {formatMoney(netTotal)}
            </Tooltip>
          </td>
          <td />
        </tr>
      </tfoot>
      </table>
      </div>
    </>
  );
}
