import { describe, expect, it } from "vitest";
import { formatMoney, splitEvenly, toNumber } from "./money";

describe("formatMoney", () => {
  it("formats a number as PHP currency", () => {
    expect(formatMoney(1234.5)).toBe("₱1,234.50");
  });

  it("formats a numeric string the same way", () => {
    expect(formatMoney("1234.5")).toBe("₱1,234.50");
  });

  it("formats zero and negative amounts", () => {
    expect(formatMoney(0)).toBe("₱0.00");
    expect(formatMoney(-50)).toBe("-₱50.00");
  });
});

describe("toNumber", () => {
  it("passes a number through unchanged", () => {
    expect(toNumber(42.5)).toBe(42.5);
  });

  it("parses a numeric string", () => {
    expect(toNumber("42.50")).toBe(42.5);
  });

  // $queryRaw via @prisma/adapter-pg returns NUMERIC/DECIMAL columns as
  // Decimal instances, not plain strings — a prior version of this function
  // only special-cased `typeof === "string"` and returned anything else
  // (including a Decimal object) unconverted, which then silently became
  // string concatenation instead of addition the moment it was accumulated
  // with `+=`. This stands in for that shape without importing Prisma.
  it("converts a Decimal-like object (via its own toString)", () => {
    const decimalLike = { toString: () => "42.50" };
    const result = toNumber(decimalLike);
    expect(result).toBe(42.5);
    expect(typeof result).toBe("number");
  });

  it("accumulates Decimal-like values correctly with +=, not as string concatenation", () => {
    const rows = [{ toString: () => "100" }, { toString: () => "25" }, { toString: () => "5" }];
    let total = 0;
    for (const row of rows) total += toNumber(row);
    expect(total).toBe(130);
  });
});

describe("splitEvenly", () => {
  it("splits to the centavo and always adds back up", () => {
    expect(splitEvenly(30, 3)).toEqual([10, 10, 10]);
    expect(splitEvenly(100, 3)).toEqual([33.34, 33.33, 33.33]);
    expect(splitEvenly(0.05, 2)).toEqual([0.03, 0.02]);
    const parts = splitEvenly(123.45, 7);
    expect(Math.round(parts.reduce((a, b) => a + b, 0) * 100)).toBe(12345);
  });

  it("returns nothing for zero parts", () => {
    expect(splitEvenly(30, 0)).toEqual([]);
  });
});
