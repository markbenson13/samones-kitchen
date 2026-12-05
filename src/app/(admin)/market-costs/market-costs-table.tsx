"use client";

import { Fragment, useMemo, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { formatMoney, splitEvenly, toNumber } from "@/lib/money";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { BulkDeleteBar } from "@/components/bulk-delete-bar";
import { CollapsibleGroup } from "@/components/collapsible-group";
import { useToast, withToast } from "@/components/toast";
import {
  SortableHeader,
  nextSortState,
  compareValues,
  type SortState,
} from "@/components/sortable-header";
import { STICKY_TABLE_WRAPPER, STICKY_THEAD } from "@/components/sticky-table";

type CostRow = {
  id: string;
  description: string;
  amount: string;
  date: string;
  dish: string;
  // "Shared", the dish's name, or null when untagged.
  dishName: string | null;
  // For a shared cost: the dishes it's split across (evenly).
  sharedWith: string[];
  sharedNames: string[];
};

// Splits one day's costs into per-dish sections: dishes A→Z, then Shared,
// then Untagged. Returns null when nothing that day is tagged, so older
// untagged days keep their plain flat list.
function groupByDish(items: CostRow[]) {
  if (items.every((item) => !item.dishName)) return null;
  const sections = new Map<string, { label: string; rank: number; items: CostRow[]; subtotal: number }>();
  for (const item of items) {
    const label = item.dishName ?? "Untagged";
    const rank = !item.dishName ? 2 : item.dish === "shared" ? 1 : 0;
    const section = sections.get(label) ?? { label, rank, items: [], subtotal: 0 };
    section.items.push(item);
    section.subtotal += toNumber(item.amount);
    sections.set(label, section);
  }
  return [...sections.values()].sort(
    (a, b) => a.rank - b.rank || a.label.localeCompare(b.label)
  );
}

type Group = {
  key: string;
  label: string;
  items: CostRow[];
  subtotal: number;
};

type SortKey = "description" | "amount";

function sortItems(items: CostRow[], sort: SortState<SortKey>) {
  if (!sort) return items;
  const { key, dir } = sort;
  const sign = dir === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    switch (key) {
      case "description":
        return (
          sign * compareValues(a.description.toLowerCase(), b.description.toLowerCase())
        );
      case "amount":
        return sign * compareValues(toNumber(a.amount), toNumber(b.amount));
    }
  });
}

export function MarketCostsTable({
  groups,
  deleteAction,
  bulkDeleteAction,
  onEdit,
  totalLabel,
  total,
}: {
  groups: Group[];
  deleteAction: (id: string) => void | Promise<void>;
  bulkDeleteAction: (ids: string[]) => void | Promise<void>;
  onEdit: (cost: CostRow) => void;
  totalLabel: string;
  total: number;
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
      `${ids.length} market cost${ids.length === 1 ? "" : "s"} deleted.`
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
            label="Description"
            sortKey="description"
            currentSort={sort}
            onSort={(key) => setSort(nextSortState(sort, key))}
          />
          <SortableHeader
            label="Amount"
            sortKey="amount"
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
          labelColSpan={2}
          subtotal={formatMoney(group.subtotal)}
          trailingColSpan={1}
        >
          {(groupByDish(group.items) ?? [{ label: "", rank: 0, items: group.items, subtotal: 0 }]).map((section) => (
            <Fragment key={section.label || "all"}>
            {section.label && (
              <tr className="bg-brand-cream/30">
                <td />
                <td className="px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-brand-brown-light">
                  {section.label}
                  <span className="ml-2 font-normal normal-case tracking-normal">
                    {section.items.length} item{section.items.length === 1 ? "" : "s"}
                  </span>
                </td>
                <td className="px-4 py-1.5 text-xs font-semibold text-brand-brown-light">
                  {formatMoney(section.subtotal)}
                </td>
                <td />
              </tr>
            )}
          {section.items.map((cost) => (
            <tr key={cost.id}>
              <td className="px-4 py-3">
                <input suppressHydrationWarning
                  type="checkbox"
                  checked={selected.has(cost.id)}
                  onChange={() => toggleOne(cost.id)}
                  className="h-4 w-4 rounded border-brand-tan text-brand-red focus:ring-brand-red"
                />
              </td>
              <td className="px-4 py-3 font-medium text-brand-brown">
                {cost.description}
                {cost.dish === "shared" && (
                  <span className="block text-xs font-normal text-brand-brown-light">
                    {cost.sharedNames.length > 0
                      ? `${formatMoney(splitEvenly(toNumber(cost.amount), cost.sharedNames.length)[0])}${
                          cost.sharedNames.length > 1 ? " each" : ""
                        } · ${cost.sharedNames.join(", ")}`
                      : "Split by sales (no dishes ticked)"}
                  </span>
                )}
              </td>
              <td className="px-4 py-3">{formatMoney(cost.amount)}</td>
              <td className="px-4 py-3 text-right">
                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => onEdit(cost)}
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
                        () => deleteAction(cost.id),
                        `"${cost.description}" deleted.`
                      );
                    }}
                  >
                    <ConfirmSubmitButton
                      spinnerClassName="h-3 w-3"
                      confirmTitle="Delete this market cost?"
                      confirmMessage={`This will permanently delete "${cost.description}". This cannot be undone.`}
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
          ))}
            </Fragment>
          ))}
        </CollapsibleGroup>
      ))}
      <tfoot className="border-t-2 border-brand-tan bg-brand-cream">
        <tr>
          <td className="px-4 py-3 font-medium text-brand-brown" colSpan={2}>
            {totalLabel}
          </td>
          <td className="px-4 py-3 font-semibold text-brand-brown">
            {formatMoney(total)}
          </td>
          <td />
        </tr>
      </tfoot>
      </table>
      </div>
    </>
  );
}
