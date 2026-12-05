import { describe, expect, it } from "vitest";
import { DELIVERY_STEPS, compareRoute, isForward, parseUnit } from "./delivery-route";

describe("parseUnit", () => {
  it("reads the floor from the unit number", () => {
    expect(parseUnit("AA-4312A")).toEqual({ code: "AA", unit: "4312A", floor: 43 });
    expect(parseUnit("AA-1603").floor).toBe(16);
    expect(parseUnit("PK-408").floor).toBe(4);
  });

  it("puts penthouses above numbered floors and leaves non-floor units without one", () => {
    expect(parseUnit("AA-PH19").floor).toBeGreaterThan(parseUnit("AA-5021").floor!);
    expect(parseUnit("AS-Lobby").floor).toBeNull();
    expect(parseUnit("AS-PMO").floor).toBeNull();
  });
});

describe("compareRoute", () => {
  it("walks Amina, Soraya, Kiran, Astra, Celeste, Lumiere, top floor down", () => {
    const units = [
      "LL-1201",
      "PC-PH17",
      "AS-Lobby",
      "PA-3507",
      "AA-402",
      "PK-3710",
      "AS-1916",
      "AA-PH19",
      "AA-4312A",
      "XY-999",
      "AS-903",
    ];
    expect([...units].sort(compareRoute)).toEqual([
      "AA-PH19",
      "AA-4312A",
      "AA-402",
      "AS-1916",
      "AS-903",
      "AS-Lobby",
      "PK-3710",
      "PA-3507",
      "PC-PH17",
      "LL-1201",
      "XY-999",
    ]);
  });
});

describe("isForward", () => {
  it("allows staying or moving forward, not backwards", () => {
    expect(isForward(DELIVERY_STEPS, "Pending", "Delivered")).toBe(true);
    expect(isForward(DELIVERY_STEPS, "Delivered", "Delivered")).toBe(true);
    expect(isForward(DELIVERY_STEPS, "Delivered", "For dispatch")).toBe(false);
  });
});
