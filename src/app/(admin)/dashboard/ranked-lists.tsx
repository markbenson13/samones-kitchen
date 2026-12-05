"use client";

import { useRef, useState, type ReactNode } from "react";
import { formatMoney } from "@/lib/money";
import { Tooltip } from "@/components/tooltip";

// Dashboard rankings: every entry is kept, 10 are shown, and "Show all"
// reveals the rest inside the card without changing its size — the list
// keeps the height it had with 10 rows and scrolls.

const SHOWN = 10;

function RankedList<T>({
  rows,
  rowKey,
  render,
  empty,
}: {
  rows: T[];
  rowKey: (row: T) => string;
  render: (row: T) => ReactNode;
  empty: string;
}) {
  // Height of the list with 10 rows, measured when "Show all" is pressed;
  // the expanded list is held to it.
  const [lockedHeight, setLockedHeight] = useState<number | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  if (rows.length === 0) return <p className="mt-4 text-sm text-brand-brown-light">{empty}</p>;
  const showAll = lockedHeight !== null;
  const visible = showAll ? rows : rows.slice(0, SHOWN);
  return (
    <>
      <ol
        ref={listRef}
        style={showAll ? { height: lockedHeight } : undefined}
        className={`mt-4 space-y-3 ${showAll ? "overflow-y-auto overscroll-contain pr-1" : ""}`}
      >
        {visible.map((row, i) => (
          <li key={rowKey(row)} className="flex items-start gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-cream text-xs font-semibold text-brand-brown">
              {i + 1}
            </span>
            {/* Stacked below sm so the name always gets a full line; side by
                side from sm up. */}
            <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
              {render(row)}
            </div>
          </li>
        ))}
      </ol>
      {rows.length > SHOWN && (
        <button
          type="button"
          onClick={() =>
            setLockedHeight(showAll ? null : (listRef.current?.offsetHeight ?? null))
          }
          className="mt-4 text-sm font-medium text-brand-red hover:underline"
        >
          {showAll ? `Show top ${SHOWN}` : `Show all (${rows.length})`}
        </button>
      )}
    </>
  );
}

type RevenueRow = { id: string; name: string; category: string | null; revenue: number; quantity: number };
type FastestRow = {
  id: string;
  name: string;
  category: string | null;
  typical: string;
  fastest: string;
  soldOutDays: number;
  cookedDays: number;
  typicalMade: number;
};

export function TopFoodItems({
  byRevenue,
  fastest,
}: {
  byRevenue: RevenueRow[];
  fastest: FastestRow[];
}) {
  const [tab, setTab] = useState<"revenue" | "fastest">("revenue");
  // Food Items categories; Main Dishes first so Rice and desserts (sold every
  // day) don't crowd out the dishes being compared. "All" includes
  // uncategorized items.
  const [category, setCategory] = useState<string>("Main Dishes");
  const tabs = [
    { id: "revenue" as const, label: "By revenue" },
    { id: "fastest" as const, label: "Fastest sellers" },
  ];
  // Fastest sellers never includes desserts (sold from stock).
  const categories = ["Main Dishes", "Soups", "Sides", ...(tab === "revenue" ? ["Desserts"] : []), "All"];
  const shownCategory = categories.includes(category) ? category : "Main Dishes";
  const inCategory = <T extends { category: string | null }>(rows: T[]) =>
    shownCategory === "All" ? rows : rows.filter((row) => row.category === shownCategory);

  return (
    <section className="rounded-xl border border-brand-tan bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-brand-brown">Top food items</h2>
        <div className="flex gap-1 rounded-md bg-brand-cream p-0.5" role="tablist">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                tab === item.id ? "bg-white text-brand-brown shadow-sm" : "text-brand-brown-light hover:text-brand-brown"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Category">
        {categories.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={shownCategory === name}
            onClick={() => setCategory(name)}
            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
              shownCategory === name
                ? "border-brand-red bg-brand-red text-white"
                : "border-brand-tan text-brand-brown-light hover:border-brand-brown-light hover:text-brand-brown"
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      {tab === "revenue" ? (
        <>
          <p className="mt-1 text-xs text-brand-brown-light">
            All time · by revenue (not affected by the dates above).
          </p>
          <RankedList
            key={`revenue-${shownCategory}`}
            rows={inCategory(byRevenue)}
            rowKey={(row) => row.id}
            empty={shownCategory === "All" ? "No sales yet." : `No ${shownCategory.toLowerCase()} sold yet.`}
            render={(item) => (
              <>
                <p className="min-w-16 truncate text-sm text-brand-brown">{item.name}</p>
                <p className="shrink-0 text-xs text-brand-brown-light">
                  <span className="font-medium text-brand-brown">{formatMoney(item.revenue)}</span>
                  <span className="ml-1.5">{item.quantity} sold</span>
                </p>
              </>
            )}
          />
        </>
      ) : (
        <>
          <p className="mt-1 text-xs text-brand-brown-light">
            All time · earliest typical sell-out first, from when the last tub&apos;s order was
            entered.{" "}
            <Tooltip content="A day counts as sold out when Sales shows sold ≥ tubs made. The time is when the order that took the last tub was entered in the app. “Typical” is the middle value across those days, so one unusual day doesn’t skew it. Dishes need at least 2 timed sell-outs to be ranked; Rice, Utensils and stock desserts are left out.">
              How it&apos;s worked out
            </Tooltip>
          </p>
          <RankedList
            key={`fastest-${shownCategory}`}
            rows={inCategory(fastest)}
            rowKey={(row) => row.id}
            empty={
              shownCategory === "All"
                ? "Not enough sold-out days yet — fill in Tubs made on Sales so sell-outs can be detected."
                : `No ${shownCategory.toLowerCase()} with enough sold-out days yet.`
            }
            render={(item) => (
              <>
                <p className="min-w-16 truncate text-sm text-brand-brown">{item.name}</p>
                <p className="shrink-0 text-xs text-brand-brown-light">
                  <Tooltip
                    content={`Fastest ever: ${item.fastest}. Usually ${item.typicalMade} tub${
                      item.typicalMade === 1 ? "" : "s"
                    } made.`}
                  >
                    <span className="font-medium text-brand-brown">by {item.typical}</span>
                  </Tooltip>
                  <span className="ml-1.5">
                    sold out {item.soldOutDays} of {item.cookedDays} days
                  </span>
                </p>
              </>
            )}
          />
        </>
      )}
    </section>
  );
}

type CustomerRow = { customerName: string; orderCount: number; totalSpend: number };

export function TopCustomers({ customers }: { customers: CustomerRow[] }) {
  return (
    <section className="rounded-xl border border-brand-tan bg-white p-6 shadow-sm">
      <h2 className="text-sm font-medium text-brand-brown">Top customers</h2>
      <p className="mt-1 text-xs text-brand-brown-light">
        All time · by number of orders (not affected by the dates above).
      </p>
      <RankedList
        rows={customers}
        rowKey={(row) => row.customerName}
        empty="No orders yet."
        render={(customer) => (
          <>
            <p className="min-w-16 truncate text-sm text-brand-brown">{customer.customerName}</p>
            <p className="shrink-0 text-xs text-brand-brown-light">
              <span className="font-medium text-brand-brown">
                {customer.orderCount} order{customer.orderCount === 1 ? "" : "s"}
              </span>
              <span className="ml-1.5">{formatMoney(customer.totalSpend)} spent</span>
            </p>
          </>
        )}
      />
    </section>
  );
}
