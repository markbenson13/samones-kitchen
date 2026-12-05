import { describe, expect, it } from "vitest";
import { parseMarketList } from "./market-list";

describe("parseMarketList", () => {
  it("splits each line into description and trailing price", () => {
    expect(parseMarketList("kamatis 120\nLiempo - 450.50")).toEqual([
      { description: "kamatis", amount: "120" },
      { description: "Liempo", amount: "450.50" },
    ]);
  });

  it("uses the last number as the price, keeping earlier numbers in the description", () => {
    expect(parseMarketList("gata 2 pcs 150")).toEqual([
      { description: "gata 2 pcs", amount: "150" },
    ]);
  });

  it("handles peso signs, thousands separators, and dot leaders", () => {
    expect(parseMarketList("Chicken ₱1,235\nSitaw ........ 135 php\nBangus: P400")).toEqual([
      { description: "Chicken", amount: "1235" },
      { description: "Sitaw", amount: "135" },
      { description: "Bangus", amount: "400" },
    ]);
  });

  it("strips bullets and numbering, and skips blank lines", () => {
    expect(parseMarketList("1. kamatis 60\n\n- luya 40\n• okra 35")).toEqual([
      { description: "kamatis", amount: "60" },
      { description: "luya", amount: "40" },
      { description: "okra", amount: "35" },
    ]);
  });

  it("keeps a line with no price, with a blank amount", () => {
    expect(parseMarketList("curry powder")).toEqual([
      { description: "curry powder", amount: "" },
    ]);
  });

  it("does not treat a lone number as a description", () => {
    expect(parseMarketList("150")).toEqual([{ description: "150", amount: "" }]);
  });
});
