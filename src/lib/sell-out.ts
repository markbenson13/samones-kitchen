// "Fastest sellers": which dishes sell out earliest in the day.
//
// A dish sold out on a day when its regular Sales row sold at least the tubs
// made that day. The sell-out time is when the order that took the last tub
// was entered in the app (orders are counted in the order they were entered).
// Times are measured from midnight of the cooking day in the shop's time zone,
// so a pre-order entered the evening before counts as "the day before".
//
// Ranked by the typical (median) sell-out time — one unusual day doesn't move
// it — then by how often the dish sells out.

export const SHOP_TIME_ZONE = "Asia/Manila";
// UTC offset of SHOP_TIME_ZONE (the Philippines has no daylight saving).
const SHOP_UTC_OFFSET = "+08:00";

export type CookedDay = { date: string; foodItemId: string; made: number; sold: number };
export type TimedOrder = { date: string; foodItemId: string; quantity: number; enteredAt: Date };

export type SellOutRow = {
  foodItemId: string;
  cookedDays: number;
  soldOutDays: number;
  // Minutes after the cooking day's midnight (negative = the day before).
  typicalMinutes: number;
  fastestMinutes: number;
  typicalMade: number;
};

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// minTimedDays: how many sold-out days with a known time a dish needs to be
// ranked (one day isn't a pattern).
export function sellOutRanking(cooked: CookedDay[], orders: TimedOrder[], minTimedDays = 2): SellOutRow[] {
  const ordersByDay = new Map<string, TimedOrder[]>();
  for (const order of orders) {
    const key = `${order.date}|${order.foodItemId}`;
    const list = ordersByDay.get(key) ?? [];
    list.push(order);
    ordersByDay.set(key, list);
  }

  const byDish = new Map<string, { cooked: number; soldOut: number; minutes: number[]; made: number[] }>();
  for (const day of cooked) {
    if (day.made <= 0) continue;
    const stat = byDish.get(day.foodItemId) ?? { cooked: 0, soldOut: 0, minutes: [], made: [] };
    stat.cooked++;
    stat.made.push(day.made);
    if (day.sold >= day.made) {
      stat.soldOut++;
      const dayStart = Date.parse(`${day.date}T00:00:00${SHOP_UTC_OFFSET}`);
      let taken = 0;
      const dayOrders = [...(ordersByDay.get(`${day.date}|${day.foodItemId}`) ?? [])].sort(
        (a, b) => a.enteredAt.getTime() - b.enteredAt.getTime()
      );
      for (const order of dayOrders) {
        taken += order.quantity;
        if (taken >= day.made) {
          stat.minutes.push((order.enteredAt.getTime() - dayStart) / 60000);
          break;
        }
      }
      // Orders never reached the tubs made (the rest was sold without an
      // order): sold out, but when isn't known.
    }
    byDish.set(day.foodItemId, stat);
  }

  return [...byDish.entries()]
    .filter(([, stat]) => stat.minutes.length >= minTimedDays)
    .map(([foodItemId, stat]) => ({
      foodItemId,
      cookedDays: stat.cooked,
      soldOutDays: stat.soldOut,
      typicalMinutes: median(stat.minutes),
      fastestMinutes: Math.min(...stat.minutes),
      typicalMade: Math.round(median(stat.made)),
    }))
    .sort(
      (a, b) =>
        a.typicalMinutes - b.typicalMinutes ||
        b.soldOutDays / b.cookedDays - a.soldOutDays / a.cookedDays
    );
}

// 660 -> "11:00 AM"; -150 -> "9:30 PM (day before)".
export function formatSellOutTime(minutes: number) {
  const dayBefore = minutes < 0;
  const clock = new Date(Date.parse(`2000-01-02T00:00:00${SHOP_UTC_OFFSET}`) + minutes * 60000);
  const time = clock.toLocaleTimeString("en-US", {
    timeZone: SHOP_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
  });
  return dayBefore ? `${time} (day before)` : time;
}
