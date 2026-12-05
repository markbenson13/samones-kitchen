import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/money";
import type { DeliveryStop } from "@/lib/delivery-offline";

// Server-side only. The Delivery run for one day: one stop per order batch
// (everything a customer ordered together), plus runners' display names for
// "With Sam". Used by the page and by the action its open tab refreshes with.
export async function loadDeliveryRun(date: string) {
  const [orders, users] = await Promise.all([
    prisma.order.findMany({
      where: { date: new Date(date) },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        orderGroupId: true,
        customerName: true,
        quantity: true,
        unitPrice: true,
        isSale: true,
        deliveryStatus: true,
        paymentStatus: true,
        paymentMode: true,
        deliveryNote: true,
        claimedBy: true,
        foodItem: { select: { name: true } },
      },
    }),
    prisma.user.findMany({ select: { email: true, name: true } }),
  ]);

  // First name, or the email before the @.
  const runnerNames: Record<string, string> = Object.fromEntries(
    users.map((user) => [
      user.email.toLowerCase(),
      user.name?.trim().split(/\s+/)[0] || user.email.split("@")[0],
    ])
  );

  const stops = new Map<string, DeliveryStop>();
  for (const order of orders) {
    const key = order.orderGroupId ?? order.id;
    const stop =
      stops.get(key) ??
      ({
        key,
        customerName: order.customerName,
        items: [],
        total: 0,
        deliveryStatus: order.deliveryStatus,
        paymentStatus: order.paymentStatus,
        paymentMode: order.paymentMode,
        deliveryNote: order.deliveryNote ?? "",
        claimedBy: order.claimedBy,
      } satisfies DeliveryStop);
    stop.items.push({ name: order.foodItem.name, quantity: order.quantity, isSale: order.isSale });
    stop.total += order.quantity * toNumber(order.unitPrice.toString());
    stops.set(key, stop);
  }

  return { stops: [...stops.values()], runnerNames, loadedAt: Date.now() };
}
