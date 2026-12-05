"use client";

import { formatShortDay } from "@/lib/date";
import { EXPENSE_DISH, SHARED_DISH } from "@/lib/market-list";
import { formatMoney, splitEvenly } from "@/lib/money";
import type { Dish } from "@/lib/trip-dishes";

export type DishOption = Dish;

export function isDishValid(dish: string, options: DishOption[]) {
  return (
    dish === SHARED_DISH || dish === EXPENSE_DISH || options.some((option) => option.id === dish)
  );
}

// "For dish" <select>: Untagged / the trip's dishes (grouped by the day
// they're on the menu) / Shared / → Expenses. A value that's no longer in the
// list (a dish since removed from a menu) is kept as an extra option rather
// than silently switching to another dish.
export function DishSelect({
  name,
  value,
  onChange,
  options,
  groups,
  currentName,
  className = "mt-1 w-full rounded-md border border-brand-tan px-3 py-2 text-sm",
}: {
  name: string;
  value: string;
  onChange: (dish: string) => void;
  options: DishOption[];
  // Day-grouped dishes; when empty, `options` is listed flat (no menus set).
  groups: { date: string; dishes: DishOption[] }[];
  currentName?: string | null;
  className?: string;
}) {
  const missing = value && !isDishValid(value, options);
  return (
    <select suppressHydrationWarning
      name={name}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`${className} ${value ? "text-brand-brown" : "text-brand-brown-light"}`}
    >
      <option value="">Untagged</option>
      {missing && <option value={value}>{currentName ?? "Other dish"}</option>}
      {groups.length > 0
        ? groups.map((group) => (
            <optgroup key={group.date} label={formatShortDay(group.date)}>
              {group.dishes.map((dish) => (
                <option key={dish.id} value={dish.id}>
                  {dish.name}
                </option>
              ))}
            </optgroup>
          ))
        : options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
      <optgroup label="Other">
        <option value={SHARED_DISH}>Shared — split across dishes</option>
        <option value={EXPENSE_DISH}>→ Expenses (not a menu dish)</option>
      </optgroup>
    </select>
  );
}

// Under a Shared row: tick the dishes the ingredient is used in; its cost is
// split evenly across them (₱30 over 3 dishes = ₱10 each). The ticked ids
// are submitted as `name` (one checkbox value per dish).
export function SharedDishTicks({
  name,
  amount,
  value,
  onChange,
  options,
  names,
}: {
  name: string;
  amount: string;
  value: string[];
  onChange: (dishIds: string[]) => void;
  options: DishOption[];
  // Names for ticked dishes no longer in `options` (removed from a menu).
  names: Map<string, string>;
}) {
  const extra = value.filter((id) => !options.some((option) => option.id === id));
  const choices = [...options, ...extra.map((id) => ({ id, name: names.get(id) ?? "Other dish" }))];
  const total = Number(amount);
  const parts = Number.isFinite(total) && total > 0 && value.length > 0 ? splitEvenly(total, value.length) : [];
  const allSame = parts.every((part) => part === parts[0]);

  return (
    <div className="rounded-md bg-brand-cream/50 px-3 py-2">
      <p className="text-xs text-brand-brown-light">
        Used in:{" "}
        {value.length === 0 ? (
          <span className="text-amber-800">tick the dishes — otherwise it&apos;s split by sales</span>
        ) : parts.length > 0 ? (
          <span className="font-medium text-brand-brown">
            {allSame
              ? `${formatMoney(parts[0])} each`
              : parts.map((part) => formatMoney(part)).join(" + ")}{" "}
            ({value.length} dish{value.length === 1 ? "" : "es"})
          </span>
        ) : (
          `${value.length} dish${value.length === 1 ? "" : "es"}`
        )}
      </p>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {choices.map((dish) => (
          <label key={dish.id} className="flex items-center gap-1.5 text-xs text-brand-brown">
            <input
              type="checkbox"
              name={name}
              value={dish.id}
              checked={value.includes(dish.id)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? choices.map((c) => c.id).filter((id) => id === dish.id || value.includes(id))
                    : value.filter((id) => id !== dish.id)
                )
              }
              className="h-3.5 w-3.5 rounded border-brand-tan text-brand-red focus:ring-brand-red"
            />
            {dish.name}
          </label>
        ))}
      </div>
    </div>
  );
}
