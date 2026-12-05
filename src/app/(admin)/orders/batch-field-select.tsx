"use client";

import { useState } from "react";
import { FormPendingReporter } from "@/components/loading-overlay";

// Inline whole-batch <select> that submits itself on change — used for the
// Orders table's "Mode" (payment mode) and "Source" columns.
export function BatchFieldSelect({
  action,
  groupKey,
  name,
  options,
  defaultValue,
  ariaLabel,
}: {
  action: (formData: FormData) => void | Promise<void>;
  groupKey: string;
  name: string;
  options: readonly string[];
  // Null for an order recorded before this field existed — shows a "—"
  // placeholder until the admin picks a real value.
  defaultValue: string | null;
  ariaLabel: string;
}) {
  const initial = defaultValue ?? "";
  const [value, setValue] = useState(initial);

  // Pick up a server-confirmed value if it changes for a reason other than
  // this select's own edit (e.g. another admin updated it).
  const [syncedValue, setSyncedValue] = useState(initial);
  if (initial !== syncedValue) {
    setSyncedValue(initial);
    setValue(initial);
  }

  // A stored value no longer in the list (or the empty placeholder) still
  // needs an <option>, or the select would silently show the first option.
  const showCurrentExtra = value !== "" && !options.includes(value);

  return (
    <form suppressHydrationWarning action={action}>
      <FormPendingReporter />
      <input suppressHydrationWarning type="hidden" name="groupKey" value={groupKey} />
      {/* Keyed on value so a change forces a fresh mount: React resets a
          form's fields to their own defaultValue once its action completes,
          and since it skips re-writing a controlled value it already
          believes is unchanged, an uncontrolled select could get silently
          snapped back to a stale option. Remounting sidesteps that. */}
      <select suppressHydrationWarning
        key={value}
        name={name}
        defaultValue={value}
        aria-label={ariaLabel}
        onChange={(e) => {
          setValue(e.target.value);
          e.currentTarget.form?.requestSubmit();
        }}
        className="rounded-md border border-brand-tan px-2 py-1 text-xs text-brand-brown"
      >
        {value === "" && (
          <option value="" disabled>
            —
          </option>
        )}
        {showCurrentExtra && <option value={value}>{value}</option>}
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </form>
  );
}
