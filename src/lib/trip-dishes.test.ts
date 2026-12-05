import { describe, expect, it } from "vitest";
import {
  coveredDates,
  datedParts,
  isAddOnOrSaleCopy,
  isExcludedFromMarketCosts,
  isSaleCopy,
  saleOnlyDishesByDate,
  tripDishes,
} from "./trip-dishes";

describe("datedParts", () => {
  const dishDates = { sinigang: "2026-12-04", pakbet: "2026-12-04", adobo: "2026-12-05" };

  it("logs a single-dish item on its dish's menu day", () => {
    expect(datedParts(400, ["adobo"], dishDates, "2026-12-04")).toEqual([
      { date: "2026-12-05", amount: 400, dishIds: ["adobo"] },
    ]);
  });

  it("splits a shared item across days by its dishes' menu days", () => {
    expect(datedParts(30, ["sinigang", "pakbet", "adobo"], dishDates, "2026-12-04")).toEqual([
      { date: "2026-12-04", amount: 20, dishIds: ["sinigang", "pakbet"] },
      { date: "2026-12-05", amount: 10, dishIds: ["adobo"] },
    ]);
  });

  it("keeps the parts adding up to the centavo", () => {
    const parts = datedParts(100, ["sinigang", "pakbet", "adobo"], dishDates, "2026-12-04");
    expect(parts.map((p) => p.amount)).toEqual([66.67, 33.33]);
  });

  it("uses the trip date for items without a dish or a known day", () => {
    expect(datedParts(85, [], dishDates, "2026-12-04")).toEqual([
      { date: "2026-12-04", amount: 85, dishIds: [] },
    ]);
    expect(datedParts(50, ["unknown"], dishDates, "2026-12-04")[0].date).toBe("2026-12-04");
  });
});

describe("saleOnlyDishesByDate", () => {
  it("flags a dish whose only sales that day were Sale-tagged (leftovers)", () => {
    expect(
      saleOnlyDishesByDate([
        // Batchoy: cooked Dec 2, leftovers sold as Sale on Dec 3.
        { date: "2026-12-02", foodItemId: "batchoy", isSale: false, amount: 15 },
        { date: "2026-12-03", foodItemId: "batchoy", isSale: true, amount: 6 },
        // Sinigang: cooked Dec 3 and some sold at Sale price the same day.
        { date: "2026-12-03", foodItemId: "sinigang", isSale: false, amount: 10 },
        { date: "2026-12-03", foodItemId: "sinigang", isSale: true, amount: 2 },
        // Zero amounts don't count either way.
        { date: "2026-12-03", foodItemId: "adobo", isSale: true, amount: 0 },
      ])
    ).toEqual({ "2026-12-03": ["batchoy"] });
  });

  it("removes a sale-only dish from that day's choices but keeps it on the day it was cooked", () => {
    const menu = {
      "2026-12-02": [{ id: "batchoy", name: "Batchoy Tagalog" }],
      "2026-12-03": [
        { id: "batchoy", name: "Batchoy Tagalog" },
        { id: "fish", name: "Fish Fillet Ala King" },
      ],
    };
    const saleOnly = { "2026-12-03": ["batchoy"] };
    expect(tripDishes(["2026-12-03"], menu, [], saleOnly).options.map((d) => d.id)).toEqual(["fish"]);
    expect(
      tripDishes(["2026-12-02", "2026-12-03"], menu, [], saleOnly).groups.map((g) => [
        g.date,
        g.dishes.map((d) => d.id),
      ])
    ).toEqual([
      ["2026-12-02", ["batchoy"]],
      ["2026-12-03", ["fish"]],
    ]);
  });
});

describe("isExcludedFromMarketCosts", () => {
  it("excludes add-ons, sale copies and anything stock-tracked in Inventory", () => {
    expect(isExcludedFromMarketCosts({ name: "Rice", inventoryTracked: false })).toBe(true);
    expect(isExcludedFromMarketCosts({ name: "Utensils", inventoryTracked: false })).toBe(true);
    expect(isExcludedFromMarketCosts({ name: "Porkchop sale", inventoryTracked: false })).toBe(true);
    expect(isExcludedFromMarketCosts({ name: "Mango Graham", inventoryTracked: true })).toBe(true);
    expect(isExcludedFromMarketCosts({ name: "Buko Pandan", inventoryTracked: true })).toBe(true);
  });

  it("keeps real dishes, including ones that mention rice", () => {
    for (const name of ["Sinigang na Liempo", "Fried Rice", "Adobong Manok"]) {
      expect(isExcludedFromMarketCosts({ name, inventoryTracked: false })).toBe(false);
      expect(isAddOnOrSaleCopy(name)).toBe(false);
    }
  });
});

describe("isSaleCopy", () => {
  it("matches the old sale copies of dishes", () => {
    for (const name of [
      "Sale gulay",
      "Porkchop sale",
      "Pakbet w isda sale",
      "Sarciadong Tilapia - Sale",
      "Chopsuey - Sale",
    ]) {
      expect(isSaleCopy(name)).toBe(true);
    }
  });

  it("does not match real dishes that merely contain the letters", () => {
    for (const name of ["Sinigang", "Wholesale rice", "Ensalada", "Salted egg"]) {
      expect(isSaleCopy(name)).toBe(false);
    }
  });
});
import { addDaysToKey, daysBetweenKeys, formatShortDay } from "./date";

describe("date keys", () => {
  it("counts days between keys, across month ends", () => {
    expect(daysBetweenKeys("2026-12-02", "2026-12-05")).toBe(3);
    expect(daysBetweenKeys("2026-11-30", "2026-12-01")).toBe(1);
    expect(daysBetweenKeys("2026-12-05", "2026-12-05")).toBe(0);
  });

  it("adds days across month and year ends", () => {
    expect(addDaysToKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToKey("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("formats a short day label", () => {
    expect(formatShortDay("2026-12-05")).toBe("Sat, Dec 5");
  });
});

describe("coveredDates", () => {
  it("lists the trip date and the following days", () => {
    expect(coveredDates("2026-12-05", 2)).toEqual(["2026-12-05", "2026-12-06"]);
    expect(coveredDates("2026-12-05", 0)).toEqual(["2026-12-05"]);
  });
});

describe("tripDishes", () => {
  const all = [
    { id: "a", name: "Adobo" },
    { id: "s", name: "Sinigang" },
    { id: "p", name: "Pakbet" },
  ];

  it("combines the covered days' menus, listing a repeated dish once under its first day", () => {
    const result = tripDishes(
      ["2026-12-05", "2026-12-06"],
      {
        "2026-12-05": [{ id: "s", name: "Sinigang" }, { id: "p", name: "Pakbet" }],
        "2026-12-06": [{ id: "a", name: "Adobo" }, { id: "p", name: "Pakbet" }],
        "2026-12-07": [{ id: "x", name: "Not covered" }],
      },
      all
    );
    expect(result.hasMenu).toBe(true);
    expect(result.groups).toEqual([
      { date: "2026-12-05", dishes: [{ id: "s", name: "Sinigang" }, { id: "p", name: "Pakbet" }] },
      { date: "2026-12-06", dishes: [{ id: "a", name: "Adobo" }] },
    ]);
    expect(result.options.map((d) => d.id)).toEqual(["s", "p", "a"]);
  });

  it("leaves sale copies, Rice and Utensils out of the menu-based choices", () => {
    const result = tripDishes(
      ["2026-12-05"],
      {
        "2026-12-05": [
          { id: "c", name: "Chopsuey" },
          { id: "cs", name: "Chopsuey - Sale" },
          { id: "r", name: "Rice" },
          { id: "u", name: "Utensils" },
        ],
      },
      all
    );
    expect(result.options).toEqual([{ id: "c", name: "Chopsuey" }]);
  });

  it("offers every dish when none of the covered days has a menu", () => {
    const result = tripDishes(["2026-12-05"], {}, all);
    expect(result).toEqual({ hasMenu: false, groups: [], options: all });
  });
});
