import { DELIVERY_STEPS, PAYMENT_STEPS, isForward } from "@/lib/delivery-route";

// Shared by the Delivery run page (which works offline) and its save action.

export type DeliveryStop = {
  key: string;
  customerName: string;
  items: { name: string; quantity: number; isSale: boolean }[];
  total: number;
  deliveryStatus: string;
  paymentStatus: string;
  paymentMode: string;
  deliveryNote: string;
  claimedBy: string | null;
};

// One change to one order (a whole batch — every item a customer ordered
// together). Several are sent at once when a phone syncs after being offline.
export type DeliveryUpdate = {
  groupKey: string;
  deliveryStatus?: string;
  paymentStatus?: string;
  paymentMode?: string;
  deliveryNote?: string;
  // Put the order in the signed-in runner's basket, or give it back.
  basket?: "take" | "release";
  // Allows moving a status backwards (an explicit Undo). Without it, an
  // older change never undoes a newer one.
  undo?: boolean;
};

export type DeliveryUpdateResult = { groupKey: string; ok: boolean; message?: string };

// A change saved on the phone, waiting to be sent.
export type QueuedUpdate = { id: string; at: number; update: DeliveryUpdate };

// Applies one change to the phone's copy of a stop, with the same rules the
// server uses (src/app/actions/deliveries.ts), so the card updates the moment
// it's tapped — even offline. The server has the final say when it syncs
// (e.g. someone else took the order first).
export function applyToStop(stop: DeliveryStop, update: DeliveryUpdate, me: string): DeliveryStop {
  const next = { ...stop };
  if (update.basket === "take" && (!next.claimedBy || next.claimedBy === me)) {
    next.claimedBy = me;
    if (next.deliveryStatus === "Pending") next.deliveryStatus = "For dispatch";
  } else if (update.basket === "release" && (!next.claimedBy || next.claimedBy === me)) {
    next.claimedBy = null;
  }
  if (
    update.deliveryStatus &&
    (update.undo || isForward(DELIVERY_STEPS, next.deliveryStatus, update.deliveryStatus))
  ) {
    next.deliveryStatus = update.deliveryStatus;
    if (update.deliveryStatus === "Delivered" && !next.claimedBy) next.claimedBy = me;
  }
  if (
    update.paymentStatus &&
    (update.undo || isForward(PAYMENT_STEPS, next.paymentStatus, update.paymentStatus))
  ) {
    next.paymentStatus = update.paymentStatus;
  }
  if (update.paymentMode) next.paymentMode = update.paymentMode;
  if (update.deliveryNote !== undefined) next.deliveryNote = update.deliveryNote.trim();
  return next;
}

// The phone's view: the last copy from the server with every waiting change
// applied on top, in the order they were made.
export function withQueuedUpdates(stops: DeliveryStop[], queue: QueuedUpdate[], me: string) {
  if (queue.length === 0) return stops;
  return stops.map((stop) =>
    queue
      .filter((queued) => queued.update.groupKey === stop.key)
      .reduce((current, queued) => applyToStop(current, queued.update, me), stop)
  );
}
