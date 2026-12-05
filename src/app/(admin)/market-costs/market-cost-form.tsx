"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { useToast, withToast } from "@/components/toast";
import {
  EXPENSE_DISH,
  SHARED_DISH,
  itemKey,
  mergeMarketRows,
  type MarketListRow,
} from "@/lib/market-list";
import { resolveRemembered, type DishMemoryEntry } from "@/lib/dish-memory";
import { MarketListImport } from "./market-list-import";
import { DishSelect, SharedDishTicks, isDishValid, type DishOption } from "./dish-picker";
import { coveredDates, tripDishes } from "@/lib/trip-dishes";
import { addDaysToKey, daysBetweenKeys } from "@/lib/date";
import { DayMenuStep, type DayMenuItem } from "./day-menu-step";

export type EditingCost = {
  id: string;
  description: string;
  amount: string;
  date: string;
  dish: string;
  dishName: string | null;
  sharedWith: string[];
};

type Tag = { dish: string; sharedWith: string[] };

// A trip's list usually covers a couple of days of cooking; up to a week, so
// a few missed days can be caught up in one go.
const DEFAULT_COVER_DAYS = 2;
const MAX_COVER_DAYS = 7;

// `id` is a stable client-side key (not saved) so a row keeps its identity —
// and its checkbox selection — when rows above it are removed.
type Row = MarketListRow & { id: number; dish: string; sharedWith: string[] };
let nextRowId = 0;
function newRow(fields: Partial<MarketListRow> = {}): Row {
  return {
    id: nextRowId++,
    description: "",
    amount: "",
    ...fields,
    dish: fields.dish ?? "",
    sharedWith: fields.dish === SHARED_DISH ? (fields.sharedWith ?? []) : [],
  };
}

export function MarketCostForm({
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
  editingCost,
  onCancelEdit,
}: {
  action: (formData: FormData) => void | Promise<void>;
  // Handles one or more brand-new rows from one market trip in a single
  // submission — separate from `action` (upsertMarketCost), which only ever
  // edits the single existing row loaded into the form below.
  createAction: (formData: FormData) => Promise<{ marketCosts: number; expenses: number; expensesSkipped: number }>;
  // Reads a photo of the market list into rows (Gemini); only offered when
  // GEMINI_API_KEY is set. Paste list works either way.
  scanAction: (formData: FormData) => Promise<MarketListRow[]>;
  scanEnabled: boolean;
  defaultDate: string;
  // Each day's menu (keyed YYYY-MM-DD) and every active dish, for the
  // "For dish" picker.
  menuByDate: Record<string, DayMenuItem[]>;
  allDishes: DishOption[];
  // itemKey(description) -> what that ingredient was bought for on past
  // trips (see src/lib/dish-memory.ts).
  dishMemory: Record<string, DishMemoryEntry>;
  // Shared daily menu (same as Orders) — set from the form's first step.
  addMenuAction: (formData: FormData) => void | Promise<void>;
  removeMenuAction: (dailyMenuId: string) => void | Promise<void>;
  editingCost?: EditingCost | null;
  onCancelEdit?: () => void;
}) {
  // ---- Editing one existing cost — unchanged single-row behavior ----
  const [id, setId] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [editDate, setEditDate] = useState(defaultDate);
  const [editDish, setEditDish] = useState("");
  const [editSharedWith, setEditSharedWith] = useState<string[]>([]);

  // ---- Adding new costs — one or more rows from the same market trip ----
  const [rows, setRows] = useState<Row[]>(() => [newRow()]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [addDate, setAddDate] = useState(defaultDate);
  // One trip usually buys for more than one day of cooking.
  const [coverDays, setCoverDays] = useState(DEFAULT_COVER_DAYS);
  const toast = useToast();

  // Seeded with null (not `editingCost`) so this still syncs correctly the
  // first time this component renders, since it only mounts once its
  // collapsible section is expanded — which can happen already mid-edit.
  const [syncedEditingCost, setSyncedEditingCost] =
    useState<EditingCost | null>(null);
  if (editingCost && editingCost !== syncedEditingCost) {
    setSyncedEditingCost(editingCost);
    setId(editingCost.id);
    setDescription(editingCost.description);
    setAmount(editingCost.amount);
    setEditDate(editingCost.date);
    setEditDish(editingCost.dish);
    setEditSharedWith(editingCost.sharedWith);
  }

  function resetEditForm() {
    setId("");
    setDescription("");
    setAmount("");
    setEditDate(defaultDate);
    setEditDish("");
    setEditSharedWith([]);
    onCancelEdit?.();
  }

  const addDates = coveredDates(addDate, coverDays);
  const addDishes = tripDishes(addDates, menuByDate, allDishes);
  // Editing a single cost: offer the dishes of its date and the following
  // few days (what a typical trip covers).
  const editDishes = tripDishes(coveredDates(editDate, 3), menuByDate, allDishes);

  const tripDishIds = addDishes.options.map((option) => option.id);
  const nameById = new Map(allDishes.map((dish) => [dish.id, dish.name]));
  for (const group of Object.values(menuByDate)) {
    for (const dish of group) nameById.set(dish.id, dish.name);
  }

  // What this ingredient was bought for on past trips, applied to this trip's
  // dishes: one of its dishes on the menu -> that dish; several -> Shared
  // across them; last sent to Expenses -> Expenses. Null if nothing applies.
  function rememberedTag(text: string): Tag | null {
    return resolveRemembered(dishMemory[itemKey(text)], tripDishIds);
  }

  // Keeps a guessed tag only if it fits this trip's dishes.
  function validTag(tag: Tag): Tag {
    if (tag.dish === SHARED_DISH) {
      const onTrip = tag.sharedWith.filter((id) => tripDishIds.includes(id));
      if (onTrip.length > 1) return { dish: SHARED_DISH, sharedWith: onTrip };
      return { dish: onTrip[0] ?? "", sharedWith: [] };
    }
    return isDishValid(tag.dish, addDishes.options) ? { dish: tag.dish, sharedWith: [] } : { dish: "", sharedWith: [] };
  }

  // When the trip's dishes change (a dish added to a menu, or the dates
  // changed), fill remembered tags into rows that are still untagged — so
  // setting the menu after scanning still fills the "For dish" column.
  const dishListKey = `${addDates.join(",")}|${tripDishIds.join(",")}`;
  const [syncedDishListKey, setSyncedDishListKey] = useState(dishListKey);
  if (dishListKey !== syncedDishListKey) {
    setSyncedDishListKey(dishListKey);
    setRows((prev) =>
      prev.map((row) => {
        if (row.dish) return row;
        const tag = rememberedTag(row.description);
        return tag ? { ...row, ...tag } : row;
      })
    );
  }

  // Picking a tag from the dropdown. Choosing Shared pre-ticks the dishes
  // this ingredient is remembered for (if 2+ are on the trip), else every
  // dish on the trip — untick the ones it isn't used in.
  function chooseDish(row: Row, dish: string): Row {
    if (dish !== SHARED_DISH) return { ...row, dish, sharedWith: [] };
    const remembered = rememberedTag(row.description);
    const sharedWith =
      remembered?.dish === SHARED_DISH ? remembered.sharedWith : [...tripDishIds];
    return { ...row, dish, sharedWith };
  }

  // Orders rows by the trip's menu order, then Shared, then → Expenses, then
  // Untagged — keeping each group's original order.
  function sortRowsByDish() {
    const count = tripDishIds.length;
    const position = (dish: string) => {
      if (!dish) return count + 3;
      if (dish === SHARED_DISH) return count + 1;
      if (dish === EXPENSE_DISH) return count + 2;
      const index = tripDishIds.indexOf(dish);
      return index === -1 ? count + 0.5 : index;
    };
    setRows((prev) => [...prev].sort((a, b) => position(a.dish) - position(b.dish)));
  }

  function resetAddForm() {
    setRows([newRow()]);
    setSelected(new Set());
    setAddDate(defaultDate);
    setCoverDays(DEFAULT_COVER_DAYS);
    onCancelEdit?.();
  }

  function updateRow(id: number, patch: (row: Row) => Row) {
    setRows((prev) => prev.map((row) => (row.id === id ? patch(row) : row)));
  }

  function addRow() {
    setRows((prev) => [...prev, newRow()]);
  }

  // Scanned/pasted rows replace any blank rows and go after rows the admin
  // already typed. Items already in the list (e.g. the same photo scanned
  // twice) are skipped, never overwriting manual entries.
  // Tag: what this ingredient was bought for before (memory) wins over the
  // scan's guess; a guess that doesn't fit this trip's dishes is dropped.
  function addImportedRows(imported: MarketListRow[]) {
    const withDishes = imported.map((row) =>
      newRow({
        ...row,
        ...(rememberedTag(row.description) ??
          validTag({ dish: row.dish ?? "", sharedWith: row.sharedWith ?? [] })),
      })
    );
    const result = mergeMarketRows(rows, withDishes);
    setRows(result.rows.length > 0 ? result.rows : [newRow()]);
    return { added: result.added, skipped: result.skipped };
  }

  // Removing every row leaves one blank row, so the form is never empty.
  function removeRows(ids: Set<number>) {
    setRows((prev) => {
      const next = prev.filter((row) => !ids.has(row.id));
      return next.length > 0 ? next : [newRow()];
    });
    setSelected((prev) => new Set([...prev].filter((id) => !ids.has(id))));
  }

  function toggleSelected(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allSelected = rows.length > 0 && rows.every((row) => selected.has(row.id));
  const selectedCount = rows.filter((row) => selected.has(row.id)).length;

  if (editingCost) {
    return (
      <form suppressHydrationWarning
        action={async (formData) => {
          const ok = await withToast(
            toast,
            () => action(formData),
            editDish === EXPENSE_DISH
              ? `"${description}" moved to Expenses (Market supplies).`
              : `"${description}" updated.`
          );
          if (ok) resetEditForm();
        }}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <input suppressHydrationWarning type="hidden" name="id" value={id} />
        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-brand-brown-light">
            Description
          </label>
          <input suppressHydrationWarning
            name="description"
            type="text"
            required
            placeholder="e.g. Chicken, vegetables"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full rounded-md border border-brand-tan px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-brand-brown-light">
            Amount
          </label>
          <input suppressHydrationWarning
            name="amount"
            type="number"
            step="0.01"
            min="0"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mt-1 w-full rounded-md border border-brand-tan px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-brand-brown-light">
            Date
          </label>
          <input suppressHydrationWarning
            name="date"
            type="date"
            value={editDate}
            onChange={(e) => setEditDate(e.target.value)}
            className="mt-1 w-full rounded-md border border-brand-tan px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-brand-brown-light">
            For dish
          </label>
          <DishSelect
            name="dish"
            value={editDish}
            onChange={(dish) => {
              setEditDish(dish);
              if (dish === SHARED_DISH && editSharedWith.length === 0) {
                setEditSharedWith(editDishes.options.map((option) => option.id));
              }
            }}
            options={editDishes.options}
            groups={editDishes.groups}
            currentName={editingCost.dishName}
          />
        </div>
        {editDish === SHARED_DISH && (
          <div className="sm:col-span-2 lg:col-span-5">
            <SharedDishTicks
              name="shared"
              amount={amount}
              value={editSharedWith}
              onChange={setEditSharedWith}
              options={editDishes.options}
              names={nameById}
            />
          </div>
        )}

        <div className="flex items-end gap-2 lg:col-span-5">
          <ConfirmSubmitButton
            pendingText="Updating…"
            confirmTitle="Save changes?"
            confirmMessage={`This will update "${description}".`}
            confirmLabel="Save changes"
            className="rounded-md bg-brand-red px-4 py-2 text-sm font-medium text-white hover:bg-brand-red-dark"
          >
            Update cost
          </ConfirmSubmitButton>
          <button
            type="button"
            onClick={resetEditForm}
            className="rounded-md border border-brand-tan px-4 py-2 text-sm font-medium text-brand-brown hover:bg-brand-cream"
          >
            Cancel
          </button>
        </div>
      </form>
    );
  }

  // The date and the menu step sit outside the costs <form> (the menu step
  // has forms of its own, and forms can't be nested); the date reaches the
  // costs form through a hidden input.
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-medium text-brand-brown-light" htmlFor="market-trip-date">
            Market trip date
          </label>
          <input suppressHydrationWarning
            id="market-trip-date"
            type="date"
            value={addDate}
            onChange={(e) => setAddDate(e.target.value)}
            className="mt-1 rounded-md border border-brand-tan px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-brand-brown-light" htmlFor="market-trip-until">
            Dishes until
          </label>
          <input suppressHydrationWarning
            id="market-trip-until"
            type="date"
            min={addDate}
            max={addDaysToKey(addDate, MAX_COVER_DAYS - 1)}
            value={addDates[addDates.length - 1]}
            onChange={(e) => {
              if (!e.target.value) return;
              const days = daysBetweenKeys(addDate, e.target.value) + 1;
              setCoverDays(Math.min(MAX_COVER_DAYS, Math.max(1, days)));
            }}
            className="mt-1 rounded-md border border-brand-tan px-3 py-2 text-sm"
          />
        </div>
        <p className="basis-full text-xs text-brand-brown-light">
          “Dishes until” is the last day this list buys for (up to {MAX_COVER_DAYS} days) — e.g. Dec 2
          until Dec 5 to catch up on a few days at once. Items are saved on their dish&apos;s menu day.
        </p>
      </div>

      <div className="rounded-md border border-brand-tan bg-brand-cream/30 p-3">
        <p className="text-sm font-medium text-brand-brown">
          1. Menu for {coverDays === 1 ? "this day" : `these ${coverDays} days`}
        </p>
        <p className="mt-0.5 text-xs text-brand-brown-light">
          The dishes you&apos;re cooking become the “For dish” choices below. Same menus as on the
          Orders page.
        </p>
        <div className="mt-3 space-y-3">
          {addDates.map((date) => (
            <DayMenuStep
              key={date}
              date={date}
              menu={menuByDate[date] ?? []}
              allDishNames={allDishes.map((dish) => dish.name)}
              addAction={addMenuAction}
              removeAction={removeMenuAction}
            />
          ))}
        </div>
        {!addDishes.hasMenu && (
          <p className="mt-3 text-xs font-medium text-amber-800">
            No menus set for these days yet, so “For dish” lists every dish.
          </p>
        )}
      </div>

    <form suppressHydrationWarning
      action={async (formData) => {
        let saved = { marketCosts: 0, expenses: 0, expensesSkipped: 0 };
        const ok = await withToast(toast, async () => {
          saved = await createAction(formData);
        });
        if (ok) {
          const parts = [];
          if (saved.marketCosts) {
            parts.push(`${saved.marketCosts} market cost${saved.marketCosts === 1 ? "" : "s"} added`);
          }
          if (saved.expenses) {
            parts.push(
              `${saved.expenses} item${saved.expenses === 1 ? "" : "s"} added to Expenses (Market supplies)`
            );
          }
          if (saved.expensesSkipped) {
            parts.push(
              `${saved.expensesSkipped} already in Expenses, not added again`
            );
          }
          toast.success(`${parts.join(" · ")}.`);
          resetAddForm();
        }
      }}
      className="space-y-3"
    >
      <input suppressHydrationWarning type="hidden" name="rowCount" value={rows.length} />
      <input suppressHydrationWarning type="hidden" name="date" value={addDate} />
      {/* Each dish's menu day, so every item is logged on the day its dish
          is served (not all on the trip date). */}
      <input
        suppressHydrationWarning
        type="hidden"
        name="dishDates"
        value={JSON.stringify(
          Object.fromEntries(
            addDishes.groups.flatMap((group) => group.dishes.map((dish) => [dish.id, group.date]))
          )
        )}
      />
      <p className="text-sm font-medium text-brand-brown">2. What you bought</p>
      <p className="-mt-2 text-xs text-brand-brown-light">
        Each item is saved on the day its dish is on the menu (a shared item is split across its
        dishes&apos; days). → Expenses and untagged items are saved on the trip date.
      </p>

      <MarketListImport
        scanEnabled={scanEnabled}
        scanAction={scanAction}
        dates={addDates}
        onRows={addImportedRows}
      />

      {rows.length > 1 && (
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-brand-cream/60 px-3 py-2 text-xs">
          <label className="flex items-center gap-2 font-medium text-brand-brown">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() =>
                setSelected(allSelected ? new Set() : new Set(rows.map((row) => row.id)))
              }
              className="h-4 w-4 rounded border-brand-tan text-brand-red focus:ring-brand-red"
            />
            Select all ({rows.length})
          </label>
          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={() => removeRows(new Set(selected))}
            className="rounded-md border border-brand-tan bg-white px-3 py-1.5 font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Remove selected{selectedCount > 0 ? ` (${selectedCount})` : ""}
          </button>
          <button
            type="button"
            onClick={() => removeRows(new Set(rows.map((row) => row.id)))}
            className="rounded-md border border-brand-tan bg-white px-3 py-1.5 font-medium text-brand-brown hover:bg-brand-cream"
          >
            Clear all
          </button>
          <button
            type="button"
            onClick={sortRowsByDish}
            className="rounded-md border border-brand-tan bg-white px-3 py-1.5 font-medium text-brand-brown hover:bg-brand-cream"
          >
            Sort by dish
          </button>
        </div>
      )}

      <div className="space-y-2">
        {rows.map((row, i) => (
          // Stacked full-width on mobile — a fixed w-32 Amount field plus a
          // Remove button don't leave enough room for Description to stay
          // usable on a narrow phone; flex-wrap alone doesn't help here
          // since flex-1 + min-w-0 lets it just shrink to near-nothing
          // instead of wrapping the row.
          <div
            key={row.id}
            className="space-y-2 border-b border-brand-tan/60 pb-3 last:border-b-0 last:pb-0 sm:border-b-0 sm:pb-0"
          >
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <div className="flex w-full items-end gap-2 sm:min-w-0 sm:flex-1">
              {rows.length > 1 && (
                <input
                  type="checkbox"
                  aria-label={`Select ${row.description || `row ${i + 1}`}`}
                  checked={selected.has(row.id)}
                  onChange={() => toggleSelected(row.id)}
                  className="mb-3 h-4 w-4 shrink-0 rounded border-brand-tan text-brand-red focus:ring-brand-red"
                />
              )}
              <div className="min-w-0 flex-1">
                {i === 0 && (
                  <label className="block text-xs font-medium text-brand-brown-light">
                    Description
                  </label>
                )}
                <input suppressHydrationWarning
                  name={`description_${i}`}
                  type="text"
                  required
                  placeholder="e.g. Chicken, vegetables"
                  value={row.description}
                  onChange={(e) =>
                    updateRow(row.id, (r) => ({ ...r, description: e.target.value }))
                  }
                  // Typed by hand: once the name is in, fill what it was
                  // bought for last time (only if still untagged).
                  onBlur={(e) => {
                    const tag = rememberedTag(e.target.value);
                    if (tag && !row.dish) updateRow(row.id, (r) => ({ ...r, ...tag }));
                  }}
                  className="mt-1 w-full rounded-md border border-brand-tan px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="w-full sm:w-48">
              {i === 0 && (
                <label className="block text-xs font-medium text-brand-brown-light">
                  For dish
                </label>
              )}
              <DishSelect
                name={`dish_${i}`}
                value={row.dish}
                onChange={(dish) => updateRow(row.id, (r) => chooseDish(r, dish))}
                options={addDishes.options}
                groups={addDishes.groups}
                currentName={nameById.get(row.dish)}
              />
            </div>
            <div className="w-full sm:w-32">
              {i === 0 && (
                <label className="block text-xs font-medium text-brand-brown-light">
                  Amount
                </label>
              )}
              <input suppressHydrationWarning
                name={`amount_${i}`}
                type="number"
                step="0.01"
                min="0"
                required
                value={row.amount}
                onChange={(e) => updateRow(row.id, (r) => ({ ...r, amount: e.target.value }))}
                className="mt-1 w-full rounded-md border border-brand-tan px-3 py-2 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => removeRows(new Set([row.id]))}
              disabled={rows.length === 1}
              className="self-start rounded-md border border-brand-tan px-3 py-2 text-xs font-medium text-brand-brown hover:bg-brand-cream disabled:cursor-not-allowed disabled:opacity-40 sm:self-auto"
            >
              Remove
            </button>
          </div>
          {row.dish === SHARED_DISH && (
            <SharedDishTicks
              name={`shared_${i}`}
              amount={row.amount}
              value={row.sharedWith}
              onChange={(sharedWith) => updateRow(row.id, (r) => ({ ...r, sharedWith }))}
              options={addDishes.options}
              names={nameById}
            />
          )}
          {row.dish === EXPENSE_DISH && (
            <p className="text-xs text-brand-brown-light">
              Saved on the Expenses page (Market supplies), not as a market cost.
            </p>
          )}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={addRow}
          className="rounded-md border border-brand-tan px-4 py-2 text-sm font-medium text-brand-brown hover:bg-brand-cream"
        >
          + Add another item
        </button>
        <SubmitButton
          pendingText="Adding…"
          className="rounded-md bg-brand-red px-4 py-2 text-sm font-medium text-white hover:bg-brand-red-dark"
        >
          Add {rows.length} item{rows.length === 1 ? "" : "s"}
        </SubmitButton>
      </div>
    </form>
    </div>
  );
}
