import { describe, expect, it } from "vitest";
import { cookSuggestions, leftoverRanking, weekdayPatterns } from "./insights";

const day = (date: string, foodItemId: string, made: number, sold: number, unitPrice = 100) => ({
  date,
  foodItemId,
  made,
  sold,
  unitPrice,
});

describe("leftoverRanking", () => {
  it("counts leftover tubs, subtracts those sold later as Sale, and values the rest", () => {
    const rows = leftoverRanking(
      [
        day("2026-12-01", "adobo", 10, 6, 150), // 4 left
        day("2026-12-03", "adobo", 8, 8, 150), // sold out
        day("2026-12-05", "adobo", 10, 9, 150), // 1 left
        day("2026-12-01", "sinigang", 5, 5),
      ],
      [
        { date: "2026-12-02", foodItemId: "adobo", quantity: 3 }, // sold off next day
        { date: "2026-12-20", foodItemId: "adobo", quantity: 9 }, // too late to count
      ]
    );
    expect(rows).toEqual([
      {
        foodItemId: "adobo",
        cookedDays: 3,
        leftoverDays: 2,
        leftoverTubs: 5,
        soldLaterTubs: 3,
        unsoldTubs: 2,
        unsoldValue: 300,
      },
    ]);
  });

  it("never counts more sold later than was left", () => {
    const [row] = leftoverRanking(
      [day("2026-12-01", "x", 10, 8)],
      [{ date: "2026-12-01", foodItemId: "x", quantity: 5 }]
    );
    expect(row).toMatchObject({ leftoverTubs: 2, soldLaterTubs: 2, unsoldTubs: 0, unsoldValue: 0 });
  });
});

describe("cookSuggestions", () => {
  const soldOutTwice = [day("2026-12-01", "x", 10, 10), day("2026-12-03", "x", 10, 10)];

  it("suggests two more when it sells out before noon", () => {
    const [row] = cookSuggestions(soldOutTwice, new Map([["x", 10 * 60 + 30]]));
    expect(row).toMatchObject({ typicalMade: 10, suggested: 12, change: "more" });
    expect(row.reason).toContain("10:30 AM");
  });

  it("suggests one more when it sells out by mid-afternoon", () => {
    const [row] = cookSuggestions(
      [day("2026-12-01", "x", 10, 10), day("2026-12-03", "x", 10, 7)],
      new Map([["x", 13 * 60]])
    );
    expect(row).toMatchObject({ suggested: 11, change: "more" });
  });

  it("keeps the usual amount when it sells out late or the time isn't known", () => {
    expect(cookSuggestions(soldOutTwice, new Map([["x", 17 * 60]]))[0]).toMatchObject({
      suggested: 10,
      change: "same",
    });
    expect(cookSuggestions(soldOutTwice)[0]).toMatchObject({ suggested: 10, change: "same" });
  });

  it("suggests less when there are leftovers most days", () => {
    const [row] = cookSuggestions([
      day("2026-12-01", "x", 15, 8),
      day("2026-12-03", "x", 15, 9),
      day("2026-12-05", "x", 15, 10),
      day("2026-12-07", "x", 15, 15),
    ]);
    expect(row).toMatchObject({ typicalMade: 15, suggested: 10, change: "less" });
  });

  it("never suggests more for a dish with leftovers most days", () => {
    const [row] = cookSuggestions([
      day("2026-12-01", "x", 5, 4),
      day("2026-12-03", "x", 5, 4),
      day("2026-12-05", "x", 8, 7),
    ]);
    expect(row).toMatchObject({ typicalMade: 5, suggested: 5, change: "same" });
  });

  it("uses only the most recent days and needs at least two", () => {
    const old = Array.from({ length: 6 }, (_, i) => day(`2026-11-0${i + 1}`, "x", 20, 5));
    const recent = Array.from({ length: 6 }, (_, i) => day(`2026-12-0${i + 1}`, "x", 10, 10));
    expect(cookSuggestions([...old, ...recent], new Map([["x", 600]]))[0]).toMatchObject({
      typicalMade: 10,
      suggested: 12,
    });
    expect(cookSuggestions([day("2026-12-01", "y", 5, 5)])).toEqual([]);
  });
});

describe("weekdayPatterns", () => {
  it("averages sales and orders per weekday and finds the top dishes", () => {
    // 2026-12-07 and 2026-12-14 are Mondays; 2026-12-08 a Tuesday.
    const rows = weekdayPatterns(
      [
        { date: "2026-12-07", foodItemId: "adobo", quantity: 10, amount: 1000 },
        { date: "2026-12-14", foodItemId: "adobo", quantity: 6, amount: 600 },
        { date: "2026-12-14", foodItemId: "rice", quantity: 30, amount: 750 },
        { date: "2026-12-08", foodItemId: "sinigang", quantity: 4, amount: 400 },
      ],
      [
        { date: "2026-12-07", batchKey: "a" },
        { date: "2026-12-07", batchKey: "a" },
        { date: "2026-12-14", batchKey: "b" },
        { date: "2026-12-14", batchKey: "c" },
      ],
      (id) => id !== "rice"
    );
    const monday = rows[1];
    expect(monday).toMatchObject({ days: 2, avgSales: 1175, avgOrders: 1.5 });
    expect(monday.topDishes).toEqual([{ foodItemId: "adobo", avgSold: 8 }]);
    expect(rows[2]).toMatchObject({ days: 1, avgSales: 400 });
    expect(rows[0]).toMatchObject({ days: 0, avgSales: 0, topDishes: [] });
  });
});
