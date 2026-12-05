import { auth } from "@/lib/auth";
import { addDaysToKey, formatGroupDate, toDateInputValue } from "@/lib/date";
import { loadDeliveryRun } from "@/lib/delivery-stops";
import { applyDeliveryUpdates, getDeliveryRun } from "@/app/actions/deliveries";
import { DeliveryRun } from "./delivery-run";

// Delivery run: the day's orders that still need delivering, in walking
// order (building, then top floor down), with each runner's basket. Works
// offline — see delivery-run.tsx and public/sw.js.
export default async function DeliveriesPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date: dateParam } = await searchParams;
  const today = toDateInputValue(new Date());
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateParam ?? "") ? dateParam! : today;

  const session = await auth();
  const me = session?.user?.email?.toLowerCase() ?? "";
  const run = await loadDeliveryRun(date);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-brand-brown">Delivery run</h1>
        <p className="mt-1 text-sm text-brand-brown-light">
          {formatGroupDate(new Date(date))} — take the orders in your basket, then go building by
          building, top floor down.
        </p>
      </div>

      <DeliveryRun
        date={date}
        previousDate={addDaysToKey(date, -1)}
        nextDate={addDaysToKey(date, 1)}
        isToday={date === today}
        todayDate={today}
        initialRun={run}
        me={me}
        applyAction={applyDeliveryUpdates}
        loadAction={getDeliveryRun}
      />
    </div>
  );
}
