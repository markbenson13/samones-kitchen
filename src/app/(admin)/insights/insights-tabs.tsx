"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/money";
import { Tooltip } from "@/components/tooltip";
import {
  WEEKDAYS,
  type CookSuggestion,
  type LeftoverRow,
  type WeekdayRow,
} from "@/lib/insights";

type Dish = { name: string; category: string | null };
type Tab = "leftovers" | "cook" | "weekdays";

const CATEGORIES = ["Main Dishes", "Soups", "Sides", "Desserts", "All"];

const tableClass = "w-full text-left text-sm";
const headClass = "border-b border-brand-tan text-xs uppercase text-brand-brown-light";
const cell = "py-2.5 pr-4";

export function InsightsTabs({
  dishes,
  leftovers,
  suggestions,
  weekdays,
}: {
  dishes: Record<string, Dish>;
  leftovers: LeftoverRow[];
  suggestions: CookSuggestion[];
  weekdays: WeekdayRow[];
}) {
  const [tab, setTab] = useState<Tab>("leftovers");
  const [category, setCategory] = useState("Main Dishes");

  const name = (id: string) => dishes[id]?.name ?? "Unknown dish";
  const inCategory = (id: string) => category === "All" || dishes[id]?.category === category;

  const tabs: { id: Tab; label: string }[] = [
    { id: "leftovers", label: "Leftovers" },
    { id: "cook", label: "What to cook" },
    { id: "weekdays", label: "Days of the week" },
  ];

  return (
    <section className="rounded-xl border border-brand-tan bg-white p-6 shadow-sm">
      <div className="flex flex-wrap gap-1 rounded-md bg-brand-cream p-0.5" role="tablist">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`flex-1 rounded px-3 py-1.5 text-sm font-medium ${
              tab === item.id ? "bg-white text-brand-brown shadow-sm" : "text-brand-brown-light hover:text-brand-brown"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5" aria-label="Category">
        {CATEGORIES.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={category === item}
            onClick={() => setCategory(item)}
            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
              category === item
                ? "border-brand-red bg-brand-red text-white"
                : "border-brand-tan text-brand-brown-light hover:border-brand-brown-light hover:text-brand-brown"
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="mt-4 overflow-x-auto">
        {tab === "leftovers" && (
          <Leftovers rows={leftovers.filter((row) => inCategory(row.foodItemId))} name={name} />
        )}
        {tab === "cook" && (
          <WhatToCook rows={suggestions.filter((row) => inCategory(row.foodItemId))} name={name} />
        )}
        {tab === "weekdays" && <Weekdays rows={weekdays} name={name} inCategory={inCategory} />}
      </div>
    </section>
  );
}

function Empty({ children }: { children: string }) {
  return <p className="py-6 text-center text-sm text-brand-brown-light">{children}</p>;
}

function Leftovers({ rows, name }: { rows: LeftoverRow[]; name: (id: string) => string }) {
  const totalUnsold = rows.reduce((sum, row) => sum + row.unsoldValue, 0);
  return (
    <>
      <p className="mb-3 text-xs text-brand-brown-light">
        Tubs left over at the end of a cooked day (Tubs made − sold on Sales). &ldquo;Sold later&rdquo; are
        leftovers sold off at the Sale price within 3 days; the rest were never sold — worth{" "}
        <span className="font-semibold text-brand-brown">{formatMoney(totalUnsold)}</span> at the regular
        price in this view. Dishes that lose the most first.
      </p>
      {rows.length === 0 ? (
        <Empty>No leftovers in this range — or Tubs made wasn&apos;t filled in on Sales.</Empty>
      ) : (
        <table className={tableClass}>
          <thead className={headClass}>
            <tr>
              <th className={cell}>Dish</th>
              <th className={`${cell} text-right`}>Days with leftovers</th>
              <th className={`${cell} text-right`}>Tubs left</th>
              <th className={`${cell} text-right`}>Sold later</th>
              <th className="py-2.5 text-right">Never sold</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-tan/60">
            {rows.map((row) => (
              <tr key={row.foodItemId}>
                <td className={`${cell} text-brand-brown`}>{name(row.foodItemId)}</td>
                <td className={`${cell} text-right text-brand-brown-light`}>
                  {row.leftoverDays} of {row.cookedDays}
                </td>
                <td className={`${cell} text-right`}>{row.leftoverTubs}</td>
                <td className={`${cell} text-right text-brand-brown-light`}>{row.soldLaterTubs}</td>
                <td className="py-2.5 text-right">
                  <span className={row.unsoldTubs > 0 ? "font-medium text-red-600" : "text-brand-brown-light"}>
                    {row.unsoldTubs} · {formatMoney(row.unsoldValue)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function WhatToCook({ rows, name }: { rows: CookSuggestion[]; name: (id: string) => string }) {
  const badge = {
    more: "bg-emerald-100 text-emerald-700",
    less: "bg-amber-100 text-amber-800",
    same: "bg-neutral-100 text-neutral-600",
  };
  return (
    <>
      <p className="mb-3 text-xs text-brand-brown-light">
        A suggested number of tubs per dish from its last 6 cooked days: more if it sells out early
        (before noon +2, by 3 PM +1), the same if it only sells out late, less if it keeps having
        leftovers. Biggest changes first. Tap a suggestion for the reason.
      </p>
      {rows.length === 0 ? (
        <Empty>Not enough cooked days yet — each dish needs at least 2 with Tubs made filled in.</Empty>
      ) : (
        <table className={tableClass}>
          <thead className={headClass}>
            <tr>
              <th className={cell}>Dish</th>
              <th className={`${cell} text-right`}>Usually made</th>
              <th className={`${cell} text-right`}>Usually sold</th>
              <th className={`${cell} text-right`}>Sold out</th>
              <th className="py-2.5 text-right">Suggested</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-tan/60">
            {rows.map((row) => (
              <tr key={row.foodItemId}>
                <td className={`${cell} text-brand-brown`}>{name(row.foodItemId)}</td>
                <td className={`${cell} text-right`}>{row.typicalMade}</td>
                <td className={`${cell} text-right text-brand-brown-light`}>{row.typicalSold}</td>
                <td className={`${cell} text-right text-brand-brown-light`}>
                  {row.soldOutDays} of {row.cookedDays}
                </td>
                <td className="py-2.5 text-right">
                  <Tooltip content={row.reason}>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge[row.change]}`}>
                      {row.suggested} tubs
                      {row.change !== "same" &&
                        ` (${row.change === "more" ? "+" : "−"}${Math.abs(row.suggested - row.typicalMade)})`}
                    </span>
                  </Tooltip>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Weekdays({
  rows,
  name,
  inCategory,
}: {
  rows: WeekdayRow[];
  name: (id: string) => string;
  inCategory: (id: string) => boolean;
}) {
  const withData = rows.filter((row) => row.days > 0);
  const best = Math.max(0, ...withData.map((row) => row.avgSales));
  return (
    <>
      <p className="mb-3 text-xs text-brand-brown-light">
        Average sales and orders on each day of the week in this range (all items), and the dishes that
        sell the most tubs on that day (in the chosen category).
      </p>
      {withData.length === 0 ? (
        <Empty>No sales in this range.</Empty>
      ) : (
        <table className={tableClass}>
          <thead className={headClass}>
            <tr>
              <th className={cell}>Day</th>
              <th className={`${cell} text-right`}>Avg sales</th>
              <th className={`${cell} text-right`}>Avg orders</th>
              <th className="py-2.5">Best sellers that day</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-tan/60">
            {rows.map((row) => {
              const top = row.topDishes.filter((dish) => inCategory(dish.foodItemId)).slice(0, 3);
              return (
                <tr key={row.weekday} className={row.days === 0 ? "text-brand-brown-light" : undefined}>
                  <td className={`${cell} text-brand-brown`}>
                    {WEEKDAYS[row.weekday]}
                    <span className="ml-1.5 text-xs text-brand-brown-light">
                      {row.days} day{row.days === 1 ? "" : "s"}
                    </span>
                  </td>
                  <td className={`${cell} text-right`}>
                    {row.days === 0 ? (
                      "—"
                    ) : (
                      <span className={row.avgSales === best ? "font-semibold text-emerald-700" : undefined}>
                        {formatMoney(row.avgSales)}
                      </span>
                    )}
                  </td>
                  <td className={`${cell} text-right text-brand-brown-light`}>
                    {row.days === 0 ? "—" : row.avgOrders.toFixed(1)}
                  </td>
                  <td className="py-2.5 text-brand-brown">
                    {top.length === 0
                      ? "—"
                      : top
                          .map((dish) => `${name(dish.foodItemId)} (${Math.round(dish.avgSold * 10) / 10})`)
                          .join(", ")}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
