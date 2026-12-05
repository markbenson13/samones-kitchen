import { describe, expect, it } from "vitest";
import { formatSellOutTime, sellOutRanking } from "./sell-out";

// Order entry times in Manila (UTC+8).
const at = (date: string, time: string) => new Date(`${date}T${time}:00+08:00`);

describe("sellOutRanking", () => {
  const cooked = [
    { date: "2026-12-01", foodItemId: "torta", made: 3, sold: 3 },
    { date: "2026-12-02", foodItemId: "torta", made: 2, sold: 2 },
    { date: "2026-12-01", foodItemId: "adobo", made: 2, sold: 2 },
    { date: "2026-12-02", foodItemId: "adobo", made: 2, sold: 2 },
    { date: "2026-12-03", foodItemId: "adobo", made: 5, sold: 4 }, // not sold out
    { date: "2026-12-01", foodItemId: "once", made: 1, sold: 1 },
  ];
  const orders = [
    // torta: sells out at 11:00 on Dec 1 (third tub), 10:00 on Dec 2
    { date: "2026-12-01", foodItemId: "torta", quantity: 2, enteredAt: at("2026-12-01", "09:00") },
    { date: "2026-12-01", foodItemId: "torta", quantity: 1, enteredAt: at("2026-12-01", "11:00") },
    { date: "2026-12-02", foodItemId: "torta", quantity: 2, enteredAt: at("2026-12-02", "10:00") },
    // adobo: 1:00 PM on Dec 1; pre-ordered the evening before for Dec 2
    { date: "2026-12-01", foodItemId: "adobo", quantity: 2, enteredAt: at("2026-12-01", "13:00") },
    { date: "2026-12-02", foodItemId: "adobo", quantity: 2, enteredAt: at("2026-12-01", "21:00") },
    { date: "2026-12-01", foodItemId: "once", quantity: 1, enteredAt: at("2026-12-01", "08:00") },
  ];

  it("ranks by typical sell-out time and counts sold-out days", () => {
    const ranking = sellOutRanking(cooked, orders);
    expect(ranking.map((r) => r.foodItemId)).toEqual(["adobo", "torta"]);
    expect(ranking[0]).toMatchObject({ cookedDays: 3, soldOutDays: 2, fastestMinutes: -180 });
    expect(ranking[1]).toMatchObject({
      cookedDays: 2,
      soldOutDays: 2,
      typicalMinutes: (660 + 600) / 2,
      fastestMinutes: 600,
      typicalMade: 3,
    });
  });

  it("leaves out dishes with fewer timed sell-outs than required", () => {
    expect(sellOutRanking(cooked, orders).some((r) => r.foodItemId === "once")).toBe(false);
    expect(sellOutRanking(cooked, orders, 1).some((r) => r.foodItemId === "once")).toBe(true);
  });

  it("ignores sold-out days whose orders never reached the tubs made", () => {
    const ranking = sellOutRanking(
      [{ date: "2026-12-01", foodItemId: "x", made: 10, sold: 10 }],
      [{ date: "2026-12-01", foodItemId: "x", quantity: 3, enteredAt: at("2026-12-01", "09:00") }],
      1
    );
    expect(ranking).toEqual([]);
  });
});

describe("formatSellOutTime", () => {
  it("formats minutes after midnight in Manila time", () => {
    expect(formatSellOutTime(662)).toBe("11:02 AM");
    expect(formatSellOutTime(-150)).toBe("9:30 PM (day before)");
  });
});
