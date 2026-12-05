// Shared by the Orders UI (client selects) and src/app/actions/orders.ts
// (validation) — a plain module, not "use server", so both sides can import
// the same lists instead of each keeping its own copy.

// GCash first: it's the default for a new order. "Cash" and "Both" stay
// selectable because older orders were recorded with them.
export const PAYMENT_MODES = ["GCash", "Maya", "Bank Transfer", "Cash", "Both"] as const;
export const DEFAULT_PAYMENT_MODE = "GCash";

// Where the customer placed the order. Nullable on Order: rows created
// before this field existed have no source and show as "—".
export const ORDER_SOURCES = ["Viber", "Facebook"] as const;
export const DEFAULT_ORDER_SOURCE = "Viber";

export function isPaymentMode(value: string) {
  return (PAYMENT_MODES as readonly string[]).includes(value);
}

export function isOrderSource(value: string) {
  return (ORDER_SOURCES as readonly string[]).includes(value);
}
