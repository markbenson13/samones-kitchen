import { describe, expect, it } from "vitest";
import { applyToStop, withQueuedUpdates, type DeliveryStop } from "./delivery-offline";

const stop: DeliveryStop = {
  key: "g1",
  customerName: "AA-4312A",
  items: [{ name: "Sinigang", quantity: 2, isSale: false }],
  total: 300,
  deliveryStatus: "Pending",
  paymentStatus: "Unpaid",
  paymentMode: "GCash",
  deliveryNote: "",
  claimedBy: null,
};
const me = "a@example.test";

describe("applyToStop", () => {
  it("taking an order puts it in my basket and marks it For dispatch", () => {
    expect(applyToStop(stop, { groupKey: "g1", basket: "take" }, me)).toMatchObject({
      claimedBy: me,
      deliveryStatus: "For dispatch",
    });
  });

  it("can't take or put back someone else's order", () => {
    const theirs = { ...stop, claimedBy: "b@example.test" };
    expect(applyToStop(theirs, { groupKey: "g1", basket: "take" }, me).claimedBy).toBe("b@example.test");
    expect(applyToStop(theirs, { groupKey: "g1", basket: "release" }, me).claimedBy).toBe("b@example.test");
  });

  it("only moves statuses forward unless it's an undo", () => {
    const delivered = { ...stop, deliveryStatus: "Delivered", paymentStatus: "Paid" };
    expect(applyToStop(delivered, { groupKey: "g1", deliveryStatus: "For dispatch" }, me).deliveryStatus).toBe("Delivered");
    expect(applyToStop(delivered, { groupKey: "g1", paymentStatus: "Unpaid" }, me).paymentStatus).toBe("Paid");
    expect(
      applyToStop(delivered, { groupKey: "g1", deliveryStatus: "For dispatch", undo: true }, me).deliveryStatus
    ).toBe("For dispatch");
  });

  it("sets payment mode and a trimmed note", () => {
    expect(
      applyToStop(stop, { groupKey: "g1", paymentMode: "Maya", deliveryNote: "  Left at lobby " }, me)
    ).toMatchObject({ paymentMode: "Maya", deliveryNote: "Left at lobby" });
  });
});

describe("withQueuedUpdates", () => {
  it("applies waiting changes in order, only to their own stop", () => {
    const other = { ...stop, key: "g2", customerName: "AS-903" };
    const result = withQueuedUpdates(
      [stop, other],
      [
        { id: "1", at: 1, update: { groupKey: "g1", basket: "take" } },
        { id: "2", at: 2, update: { groupKey: "g1", deliveryStatus: "Delivered" } },
        { id: "3", at: 3, update: { groupKey: "g1", paymentStatus: "Paid" } },
      ],
      me
    );
    expect(result[0]).toMatchObject({ claimedBy: me, deliveryStatus: "Delivered", paymentStatus: "Paid" });
    expect(result[1]).toEqual(other);
  });
});
