"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { DELIVERY_STEPS, PAYMENT_STEPS, isForward } from "@/lib/delivery-route";
import { isPaymentMode } from "@/lib/order-options";
import type { DeliveryUpdate, DeliveryUpdateResult } from "@/lib/delivery-offline";
import { loadDeliveryRun } from "@/lib/delivery-stops";

// Fresh copy of a day's run for an open Delivery run tab (it refreshes itself
// every few seconds while online, and keeps the last copy on the phone).
// Both actions report a lapsed sign-in as { signedOut: true } instead of
// throwing: production builds hide thrown messages, and the page must tell
// "signed out" (keep changes, ask to sign in) apart from "no signal".
export async function getDeliveryRun(date: string) {
  const session = await auth();
  if (!session) return { signedOut: true as const };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid date");
  return loadDeliveryRun(date);
}

// Same batch key as the Orders page: orderGroupId, or the row's own id for
// orders placed before batches existed.
function groupWhere(groupKey: string) {
  return { OR: [{ orderGroupId: groupKey }, { id: groupKey }] };
}

// A runner's first name for messages ("Already taken by Sam"), falling back
// to the part of their email before the @.
async function runnerName(email: string) {
  const user = await prisma.user.findUnique({ where: { email }, select: { name: true } });
  return user?.name?.trim().split(/\s+/)[0] || email.split("@")[0];
}

export async function applyDeliveryUpdates(
  updates: DeliveryUpdate[]
): Promise<DeliveryUpdateResult[] | { signedOut: true }> {
  const session = await auth();
  const me = session?.user?.email?.toLowerCase();
  if (!session || !me) return { signedOut: true };

  const results: DeliveryUpdateResult[] = [];
  for (const update of updates.slice(0, 200)) {
    const current = await prisma.order.findFirst({
      where: groupWhere(update.groupKey),
      select: { deliveryStatus: true, paymentStatus: true, claimedBy: true },
    });
    if (!current) {
      results.push({ groupKey: update.groupKey, ok: false, message: "Order not found (deleted?)" });
      continue;
    }

    const data: {
      deliveryStatus?: string;
      paymentStatus?: string;
      paymentMode?: string;
      deliveryNote?: string | null;
      claimedBy?: string | null;
      claimedAt?: Date | null;
    } = {};
    const notes: string[] = [];
    let deliveryStatus = current.deliveryStatus;

    if (update.basket === "take") {
      if (current.claimedBy && current.claimedBy !== me) {
        results.push({
          groupKey: update.groupKey,
          ok: false,
          message: `Already taken by ${await runnerName(current.claimedBy)}`,
        });
        continue;
      }
      data.claimedBy = me;
      data.claimedAt = new Date();
      // Taking it into a basket means it's on its way.
      if (deliveryStatus === "Pending") deliveryStatus = data.deliveryStatus = "For dispatch";
    } else if (update.basket === "release") {
      if (current.claimedBy && current.claimedBy !== me) {
        results.push({
          groupKey: update.groupKey,
          ok: false,
          message: `It's in ${await runnerName(current.claimedBy)}'s basket`,
        });
        continue;
      }
      data.claimedBy = null;
      data.claimedAt = null;
    }

    if (update.deliveryStatus !== undefined) {
      if (!(DELIVERY_STEPS as readonly string[]).includes(update.deliveryStatus)) {
        results.push({ groupKey: update.groupKey, ok: false, message: "Invalid delivery status" });
        continue;
      }
      if (update.undo || isForward(DELIVERY_STEPS, deliveryStatus, update.deliveryStatus)) {
        data.deliveryStatus = update.deliveryStatus;
        // Marking it delivered without taking it first still records who did.
        if (update.deliveryStatus === "Delivered" && !current.claimedBy && data.claimedBy === undefined) {
          data.claimedBy = me;
          data.claimedAt = new Date();
        }
      } else {
        notes.push(`kept "${deliveryStatus}"`);
      }
    }

    if (update.paymentStatus !== undefined) {
      if (!(PAYMENT_STEPS as readonly string[]).includes(update.paymentStatus)) {
        results.push({ groupKey: update.groupKey, ok: false, message: "Invalid payment status" });
        continue;
      }
      if (update.undo || isForward(PAYMENT_STEPS, current.paymentStatus, update.paymentStatus)) {
        data.paymentStatus = update.paymentStatus;
      } else {
        notes.push(`kept "${current.paymentStatus}"`);
      }
    }

    if (update.paymentMode !== undefined) {
      if (!isPaymentMode(update.paymentMode)) {
        results.push({ groupKey: update.groupKey, ok: false, message: "Invalid mode of payment" });
        continue;
      }
      data.paymentMode = update.paymentMode;
    }

    if (update.deliveryNote !== undefined) {
      data.deliveryNote = update.deliveryNote.trim() || null;
    }

    if (Object.keys(data).length > 0) {
      await prisma.order.updateMany({ where: groupWhere(update.groupKey), data });
    }
    results.push({
      groupKey: update.groupKey,
      ok: true,
      ...(notes.length ? { message: `Already further along — ${notes.join(", ")}` } : {}),
    });
  }

  revalidatePath("/deliveries");
  revalidatePath("/orders");
  revalidatePath("/dashboard");
  return results;
}
