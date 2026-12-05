import { describe, expect, it } from "vitest";
import { dishCostsByDay, dishRowCost, isRicePurchase, riceCostPerServing } from "./net-income";

describe("dishCostsByDay", () => {
  it("adds direct costs and even shares of shared ingredients per dish per day", () => {
    const costs = dishCostsByDay([
      { date: "2026-12-04", foodItemId: "sinigang", isShared: false, sharedFoodItemIds: [], amount: 720 },
      { date: "2026-12-04", foodItemId: null, isShared: true, sharedFoodItemIds: ["sinigang", "pakbet"], amount: 30 },
      { date: "2026-12-04", foodItemId: null, isShared: true, sharedFoodItemIds: [], amount: 99 },
      { date: "2026-12-04", foodItemId: null, isShared: false, sharedFoodItemIds: [], amount: 50 },
    ]);
    expect(Object.fromEntries(costs)).toEqual({
      "2026-12-04|sinigang": 735,
      "2026-12-04|pakbet": 15,
    });
  });
});

describe("dishRowCost", () => {
  const costs = new Map([
    ["2026-12-02|batchoy", 900],
    ["2026-12-04|sinigang", 735],
  ]);
  const regular = new Set(["2026-12-02|batchoy", "2026-12-04|sinigang"]);
  const hasRegular = (date: string, id: string) => regular.has(`${date}|${id}`);

  it("puts the day's cost on the regular row", () => {
    expect(dishRowCost({ date: "2026-12-02", foodItemId: "batchoy", isSale: false }, costs, hasRegular)).toBe(900);
  });

  it("gives a Sale row no cost when the regular row that day carries it", () => {
    expect(dishRowCost({ date: "2026-12-04", foodItemId: "sinigang", isSale: true }, costs, hasRegular)).toBe(0);
  });

  it("treats a Sale-only row as leftovers of a batch cooked in the last few days", () => {
    expect(dishRowCost({ date: "2026-12-03", foodItemId: "batchoy", isSale: true }, costs, hasRegular)).toBe(0);
    expect(dishRowCost({ date: "2026-12-09", foodItemId: "batchoy", isSale: true }, costs, hasRegular)).toBeNull();
  });

  it("returns null when no cost was tagged that day", () => {
    expect(dishRowCost({ date: "2026-11-01", foodItemId: "adobo", isSale: false }, costs, hasRegular)).toBeNull();
  });
});

describe("isRicePurchase", () => {
  it("recognises rice purchases by either name", () => {
    for (const name of ["Rice", "Bigas", "Bigas - Benson", "rice 5kg"]) expect(isRicePurchase(name)).toBe(true);
    for (const name of ["Fried rice", "Ricecakes", "Utensils"]) expect(isRicePurchase(name)).toBe(false);
  });
});

describe("riceCostPerServing", () => {
  const purchases = [
    { date: "2026-10-14", amount: 1000 },
    { date: "2026-10-28", amount: 1250 },
  ];
  const sales = [
    { date: "2026-10-14", quantity: 100 },
    { date: "2026-10-20", quantity: 150 },
    { date: "2026-10-28", quantity: 40 },
  ];
  const lookup = riceCostPerServing(purchases, sales);

  it("spreads a purchase over the servings sold until the next purchase", () => {
    expect(lookup("2026-10-20")).toEqual({ perServing: 4, estimated: false });
  });

  it("estimates the current bag from the previous bag's cost per serving", () => {
    expect(lookup("2026-10-30")).toEqual({ perServing: 4, estimated: true });
  });

  it("knows nothing before the first purchase", () => {
    expect(lookup("2026-10-01")).toBeNull();
  });

  it("uses the bag so far when there's only one purchase", () => {
    const only = riceCostPerServing([{ date: "2026-10-14", amount: 1000 }], sales);
    expect(only("2026-10-20")).toEqual({ perServing: 1000 / 290, estimated: true });
  });
});
