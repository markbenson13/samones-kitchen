export function formatMoney(amount: number | string): string {
  const value = typeof amount === "string" ? parseFloat(amount) : amount;
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(value);
}

// Accepts a Decimal-like object too (not just number | string) — $queryRaw
// via @prisma/adapter-pg returns NUMERIC/DECIMAL columns as Decimal
// instances, not plain strings the way a non-adapter Prisma Client would.
// Passing one through unconverted (the old `typeof === "string"` check
// treated anything else as already-a-number) let `+=` accumulation silently
// fall back to string concatenation instead of addition — Number() coerces
// all three cases (string, number, Decimal-like) to a real primitive.
export function toNumber(amount: number | string | { toString(): string }): number {
  return Number(amount);
}

// Splits an amount into n equal parts to the centavo, spreading leftover
// centavos over the first parts so they add back up exactly:
// splitEvenly(30, 3) -> [10, 10, 10]; splitEvenly(100, 3) -> [33.34, 33.33, 33.33].
export function splitEvenly(amount: number, parts: number): number[] {
  if (parts <= 0) return [];
  const totalCents = Math.round(amount * 100);
  const base = Math.floor(totalCents / parts);
  const extra = totalCents - base * parts;
  return Array.from({ length: parts }, (_, i) => (base + (i < extra ? 1 : 0)) / 100);
}
