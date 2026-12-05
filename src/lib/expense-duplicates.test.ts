import { describe, expect, it } from "vitest";
import { isSameExpense, withoutDuplicateExpenses } from "./expense-duplicates";

const rice = { description: "Rice 5kg", amount: 250, date: "2026-12-04" };

describe("isSameExpense", () => {
  it("matches the same purchase written differently", () => {
    expect(isSameExpense(rice, { description: "rice", amount: 250, date: "2026-12-04" })).toBe(true);
    expect(isSameExpense(rice, { description: "RICE 5 kg.", amount: 250.0, date: "2026-12-04" })).toBe(true);
  });

  it("does not match a different day, amount, or item", () => {
    expect(isSameExpense(rice, { ...rice, date: "2026-12-05" })).toBe(false);
    expect(isSameExpense(rice, { ...rice, amount: 260 })).toBe(false);
    expect(isSameExpense(rice, { ...rice, description: "Utensils" })).toBe(false);
  });

  it("doesn't let a very short name match everything that starts with it", () => {
    expect(isSameExpense({ ...rice, description: "Ri" }, rice)).toBe(false);
  });
});

describe("withoutDuplicateExpenses", () => {
  it("drops items already saved, and repeats within the same batch", () => {
    const result = withoutDuplicateExpenses(
      [
        { description: "Rice", amount: 250, date: "2026-12-04" },
        { description: "Graham crackers", amount: 85, date: "2026-12-04" },
        { description: "graham crackers", amount: 85, date: "2026-12-04" },
      ],
      [rice]
    );
    expect(result.kept.map((e) => e.description)).toEqual(["Graham crackers"]);
    expect(result.duplicates.map((e) => e.description)).toEqual(["Rice", "graham crackers"]);
  });
});
