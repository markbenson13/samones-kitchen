import { describe, expect, it } from "vitest";
import { mergeMarketRows, parseMarketList, toSentenceCase } from "./market-list";

describe("toSentenceCase", () => {
  it("capitalizes only the first letter and collapses spaces", () => {
    expect(toSentenceCase("  LIEMPO   2KG ")).toBe("Liempo 2kg");
    expect(toSentenceCase("kamatis 1/2kg")).toBe("Kamatis 1/2kg");
    expect(toSentenceCase("")).toBe("");
  });
});

describe("mergeMarketRows", () => {
  it("skips items already in the list, ignoring case, spaces and punctuation", () => {
    const result = mergeMarketRows(
      [{ description: "Liempo 2kg", amount: "720" }],
      [
        { description: "liempo 2 kg.", amount: "720" },
        { description: "SITAW", amount: "135" },
      ]
    );
    expect(result).toEqual({
      rows: [
        { description: "Liempo 2kg", amount: "720" },
        { description: "Sitaw", amount: "135" },
      ],
      added: 1,
      skipped: 1,
    });
  });

  it("keeps the admin's existing price, but fills one that was missing", () => {
    const result = mergeMarketRows(
      [
        { description: "Kamatis", amount: "60" },
        { description: "Luya", amount: "" },
      ],
      [
        { description: "kamatis", amount: "65" },
        { description: "luya", amount: "40" },
      ]
    );
    expect(result.rows).toEqual([
      { description: "Kamatis", amount: "60" },
      { description: "Luya", amount: "40" },
    ]);
    expect(result.skipped).toBe(2);
  });

  it("drops blank rows and duplicates within the same import", () => {
    const result = mergeMarketRows(
      [{ description: "", amount: "" }],
      [
        { description: "gata", amount: "150" },
        { description: "Gata", amount: "150" },
      ]
    );
    expect(result.rows).toEqual([{ description: "Gata", amount: "150" }]);
    expect(result).toMatchObject({ added: 1, skipped: 1 });
  });

  it("fills a missing dish from a duplicate, but never replaces one", () => {
    const result = mergeMarketRows(
      [
        { description: "Gata", amount: "150", dish: "" },
        { description: "Liempo", amount: "720", dish: "sinigang" },
      ],
      [
        { description: "gata", amount: "150", dish: "ginataan" },
        { description: "liempo", amount: "720", dish: "adobo" },
      ]
    );
    expect(result.rows.map((r) => r.dish)).toEqual(["ginataan", "sinigang"]);
  });

  it("keeps extra fields such as a row id", () => {
    const result = mergeMarketRows([], [{ id: 7, description: "okra", amount: "35" }]);
    expect(result.rows).toEqual([{ id: 7, description: "Okra", amount: "35" }]);
  });
});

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
