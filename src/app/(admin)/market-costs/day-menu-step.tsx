"use client";

import { useState } from "react";
import { Combobox } from "@/components/combobox";
import { SubmitButton } from "@/components/submit-button";
import { useToast, withToast } from "@/components/toast";
import { formatShortDay } from "@/lib/date";

export type DayMenuItem = { id: string; name: string; dailyMenuId: string };

// One day's menu inside the Market Costs "Menu for these days" step: the
// dishes cooked that day, which become "For dish" choices. It's the same
// daily menu as on the Orders page — adding or removing a dish here changes
// it there too. Rendered outside the costs <form> (forms can't be nested).
export function DayMenuStep({
  date,
  menu,
  allDishNames,
  addAction,
  removeAction,
}: {
  date: string;
  menu: DayMenuItem[];
  allDishNames: string[];
  addAction: (formData: FormData) => void | Promise<void>;
  removeAction: (dailyMenuId: string) => void | Promise<void>;
}) {
  const [name, setName] = useState("");
  const toast = useToast();
  const onMenu = new Set(menu.map((item) => item.name.toLowerCase()));
  const day = formatShortDay(date);

  return (
    <div className="flex flex-col gap-2 border-t border-brand-tan/60 pt-3 first:border-t-0 first:pt-0 lg:flex-row lg:items-start lg:gap-4">
      <p className="w-28 shrink-0 pt-1.5 text-sm font-medium text-brand-brown">{day}</p>
      <div className="min-w-0 flex-1 space-y-2">
        {menu.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {menu.map((item) => (
              <li
                key={item.dailyMenuId}
                className="flex items-center gap-2 rounded-full bg-white px-3 py-1 text-sm text-brand-brown ring-1 ring-brand-tan"
              >
                {item.name}
                <form
                  suppressHydrationWarning
                  action={async () => {
                    await withToast(
                      toast,
                      () => removeAction(item.dailyMenuId),
                      `"${item.name}" removed from ${day}'s menu.`
                    );
                  }}
                >
                  <SubmitButton
                    spinnerClassName="h-2.5 w-2.5"
                    aria-label={`Remove ${item.name} from ${day}'s menu`}
                    className="text-brand-brown-light hover:text-brand-red"
                  >
                    ×
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pt-1.5 text-xs text-brand-brown-light">No menu set for this day yet.</p>
        )}

        <form
          suppressHydrationWarning
          action={async (formData) => {
            const dishName = name.trim();
            if (onMenu.has(dishName.toLowerCase())) {
              toast.error(`"${dishName}" is already on ${day}'s menu.`);
              return;
            }
            const ok = await withToast(
              toast,
              () => addAction(formData),
              `"${dishName}" added to ${day}'s menu.`
            );
            if (ok) setName("");
          }}
          className="flex flex-wrap items-end gap-2"
        >
          <input suppressHydrationWarning type="hidden" name="date" value={date} />
          <div className="w-full sm:w-64">
            <Combobox
              name="name"
              required
              placeholder="Add a dish, e.g. Sinigang"
              value={name}
              onChange={setName}
              options={allDishNames.filter((dish) => !onMenu.has(dish.toLowerCase()))}
            />
          </div>
          <SubmitButton
            pendingText="Adding…"
            className="rounded-md border border-brand-tan bg-white px-3 py-2 text-sm font-medium text-brand-brown hover:bg-brand-cream"
          >
            Add to menu
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}
