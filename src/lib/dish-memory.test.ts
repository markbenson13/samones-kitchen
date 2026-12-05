import { describe, expect, it } from "vitest";
import { buildDishMemory, resolveRemembered } from "./dish-memory";

describe("buildDishMemory", () => {
  it("collects every dish an ingredient was used for, newest first, across shapes of the name", () => {
    const memory = buildDishMemory([
      { description: "Kamatis", kind: "shared", dishIds: ["pakbet", "sinigang"] },
      { description: "kamatis 1/2kg", kind: "dish", dishIds: ["sinigang"] },
      { description: "Kamatis", kind: "dish", dishIds: ["adobo"] },
    ]);
    expect(memory.kamatis).toEqual({ dishes: ["pakbet", "sinigang", "adobo"], expense: false });
  });

  it("marks Expenses only when the latest purchase went there", () => {
    const memory = buildDishMemory([
      { description: "Graham crackers", kind: "expense" },
      { description: "Graham crackers", kind: "dish", dishIds: ["x"] },
      { description: "Mango", kind: "dish", dishIds: ["salad"] },
      { description: "Mango", kind: "expense" },
    ]);
    expect(memory.grahamcrackers.expense).toBe(true);
    expect(memory.mango).toEqual({ dishes: ["salad"], expense: false });
  });
});

describe("resolveRemembered", () => {
  const entry = { dishes: ["sinigang", "pakbet", "adobo"], expense: false };

  it("uses the one remembered dish on this trip", () => {
    expect(resolveRemembered(entry, ["daing", "sinigang"])).toEqual({ dish: "sinigang", sharedWith: [] });
  });

  it("shares across every remembered dish on this trip, in menu order", () => {
    expect(resolveRemembered(entry, ["adobo", "daing", "sinigang"])).toEqual({
      dish: "shared",
      sharedWith: ["adobo", "sinigang"],
    });
  });

  it("returns Expenses when that's where it went last", () => {
    expect(resolveRemembered({ dishes: [], expense: true }, ["a"])).toEqual({
      dish: "expense",
      sharedWith: [],
    });
  });

  it("remembers nothing when none of its dishes are on this trip", () => {
    expect(resolveRemembered(entry, ["daing"])).toBeNull();
    expect(resolveRemembered(undefined, ["daing"])).toBeNull();
  });
});
