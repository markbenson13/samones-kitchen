import { describe, expect, it } from "vitest";
import { computeDishProfit } from "./dish-profit";

describe("computeDishProfit", () => {
  it("splits shared costs by each dish's share of sales", () => {
    const result = computeDishProfit(
      [
        { foodItemId: "sinigang", isShared: false, amount: 800 },
        { foodItemId: "ginataan", isShared: false, amount: 500 },
        { foodItemId: null, isShared: true, amount: 100 },
      ],
      [
        { foodItemId: "sinigang", revenue: 3000 },
        { foodItemId: "ginataan", revenue: 1000 },
      ]
    );
    expect(result.rows).toEqual([
      {
        foodItemId: "sinigang",
        sales: 3000,
        directCost: 800,
        sharedCost: 75,
        totalCost: 875,
        profit: 2125,
        margin: 2125 / 3000,
      },
      {
        foodItemId: "ginataan",
        sales: 1000,
        directCost: 500,
        sharedCost: 25,
        totalCost: 525,
        profit: 475,
        margin: 0.475,
      },
    ]);
    expect(result.sharedTotal).toBe(100);
    expect(result.unallocatedShared).toBe(0);
  });

  it("leaves out dishes with sales but no tagged costs, and reports untagged costs", () => {
    const result = computeDishProfit(
      [
        { foodItemId: "adobo", isShared: false, amount: 300 },
        { foodItemId: null, isShared: false, amount: 50 },
      ],
      [
        { foodItemId: "adobo", revenue: 1200 },
        { foodItemId: "menudo", revenue: 900 },
      ]
    );
    expect(result.rows.map((r) => r.foodItemId)).toEqual(["adobo"]);
    expect(result.untaggedTotal).toBe(50);
  });

  it("splits shared costs evenly when listed dishes have no sales, with no margin", () => {
    const result = computeDishProfit(
      [
        { foodItemId: "a", isShared: false, amount: 100 },
        { foodItemId: "b", isShared: false, amount: 100 },
        { foodItemId: null, isShared: true, amount: 60 },
      ],
      []
    );
    expect(result.rows.map((r) => [r.sharedCost, r.margin])).toEqual([
      [30, null],
      [30, null],
    ]);
  });

  it("splits a shared cost evenly across its ticked dishes, listing them even without direct costs", () => {
    const result = computeDishProfit(
      [
        { foodItemId: null, isShared: true, sharedFoodItemIds: ["a", "b", "c"], amount: 30 },
        { foodItemId: null, isShared: true, sharedFoodItemIds: ["a", "b", "c"], amount: 100 },
        { foodItemId: "a", isShared: false, amount: 200 },
      ],
      [
        { foodItemId: "a", revenue: 1000 },
        { foodItemId: "b", revenue: 500 },
      ]
    );
    const byId = Object.fromEntries(result.rows.map((r) => [r.foodItemId, r]));
    expect(byId.a.sharedCost).toBeCloseTo(43.34);
    expect(byId.a.totalCost).toBeCloseTo(243.34);
    expect(byId.b.sharedCost).toBeCloseTo(43.33);
    expect(byId.c).toMatchObject({ sales: 0, margin: null });
    expect(byId.c.sharedCost).toBeCloseTo(43.33);
    expect(result.sharedTotal).toBe(130);
  });

  it("reports shared costs as unallocated when no dish is tagged", () => {
    const result = computeDishProfit([{ foodItemId: null, isShared: true, amount: 90 }], []);
    expect(result.rows).toEqual([]);
    expect(result.unallocatedShared).toBe(90);
  });
});
