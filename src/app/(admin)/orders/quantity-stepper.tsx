"use client";

// − [qty] + control for picking an order item's quantity. The number input
// stays directly editable for typing a large quantity; the buttons never go
// below 1.
export function QuantityStepper({
  name,
  value,
  onChange,
  itemLabel,
  inputClassName = "w-12 rounded-md border border-brand-tan px-1 py-1 text-center text-sm",
  buttonClassName = "h-7 w-7",
}: {
  name: string;
  value: number;
  onChange: (quantity: number) => void;
  itemLabel?: string;
  inputClassName?: string;
  buttonClassName?: string;
}) {
  const suffix = itemLabel ? ` for ${itemLabel}` : "";
  const buttonClass = `flex ${buttonClassName} shrink-0 items-center justify-center rounded-md border border-brand-tan text-brand-brown hover:bg-brand-cream disabled:opacity-40 disabled:hover:bg-transparent`;

  return (
    <span className="flex items-center gap-1">
      <button
        type="button"
        aria-label={`Decrease quantity${suffix}`}
        disabled={value <= 1}
        onClick={() => onChange(Math.max(1, value - 1))}
        className={buttonClass}
      >
        −
      </button>
      <input suppressHydrationWarning
        type="number"
        name={name}
        min="1"
        step="1"
        required
        value={value}
        onChange={(e) => onChange(Math.max(1, Math.floor(Number(e.target.value)) || 1))}
        className={inputClassName}
        title="Quantity"
      />
      <button
        type="button"
        aria-label={`Increase quantity${suffix}`}
        onClick={() => onChange(value + 1)}
        className={buttonClass}
      >
        +
      </button>
    </span>
  );
}
