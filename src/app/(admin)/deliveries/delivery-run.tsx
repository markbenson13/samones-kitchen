"use client";

import { useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CloudOff, RefreshCw } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { PAYMENT_MODES } from "@/lib/order-options";
import { compareRoute, parseUnit } from "@/lib/delivery-route";
import {
  withQueuedUpdates,
  type DeliveryStop,
  type DeliveryUpdate,
  type DeliveryUpdateResult,
} from "@/lib/delivery-offline";
import { deliverySync, type Run, type SyncStatus } from "./delivery-sync";
import { BUILDINGS, buildingCode } from "../orders/building-codes";
import { useToast } from "@/components/toast";

// Offline-first Delivery run: every tap changes the card at once and is
// saved on this phone as a waiting change; delivery-sync.ts sends waiting
// changes when there's signal and keeps the last copy of the run here, so a
// reload with no signal (served by public/sw.js) still shows the list.

const SYNC_INTERVAL_MS = 15000;

type Tab = "mine" | "available" | "done";

const BUILDING_BY_CODE = new Map(BUILDINGS.map((name) => [buildingCode(name), name]));

function floorLabel(customerName: string) {
  const { floor } = parseUnit(customerName);
  if (floor === null) return "";
  if (floor >= 1000) return "Penthouse";
  return floor > 0 ? `${floor}F` : "";
}

function timeAgo(ms: number) {
  const seconds = Math.round((Date.now() - ms) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`;
}

export function DeliveryRun({
  date,
  previousDate,
  nextDate,
  isToday,
  todayDate,
  initialRun,
  me,
  applyAction,
  loadAction,
}: {
  date: string;
  previousDate: string;
  nextDate: string;
  isToday: boolean;
  todayDate: string;
  initialRun: Run;
  me: string;
  applyAction: (updates: DeliveryUpdate[]) => Promise<DeliveryUpdateResult[] | { signedOut: true }>;
  loadAction: (date: string) => Promise<Run | { signedOut: true }>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("mine");
  const sync = useSyncExternalStore(
    deliverySync.subscribe,
    deliverySync.getSnapshot,
    deliverySync.getServerSnapshot
  );
  const saved = sync.runs[date];
  const run = saved && saved.loadedAt >= initialRun.loadedAt ? saved : initialRun;
  const queue = sync.queue;
  const status = sync.status;

  // On open (and when the day changes): connect the store to the server
  // actions, keep the newer of the page's copy and this phone's copy, sync.
  // useToast() returns new functions every render — an effect event keeps
  // them out of the dependencies (otherwise this would re-sync every render).
  const notify = useEffectEvent((message: string) => toast.error(message));
  useEffect(() => {
    deliverySync.configure({ apply: applyAction, load: loadAction, notify });
    deliverySync.seed(date, initialRun);
    if (!navigator.onLine) deliverySync.setOffline();
    void deliverySync.sync(date);
  }, [date, initialRun, applyAction, loadAction]);

  // Keep trying: every 15 s while visible, when the tab comes back, and when
  // the phone says it's online again.
  useEffect(() => {
    const syncIfVisible = () => {
      if (document.visibilityState === "visible") void deliverySync.sync(date);
    };
    const goneOffline = () => deliverySync.setOffline();
    const interval = window.setInterval(syncIfVisible, SYNC_INTERVAL_MS);
    window.addEventListener("online", syncIfVisible);
    window.addEventListener("offline", goneOffline);
    document.addEventListener("visibilitychange", syncIfVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", syncIfVisible);
      window.removeEventListener("offline", goneOffline);
      document.removeEventListener("visibilitychange", syncIfVisible);
    };
  }, [date]);

  // Offline opening: register the service worker (production builds only —
  // during development it would serve stale code), and hand it the code
  // files this page already loaded so it can save them.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => registrations.forEach((registration) => registration.unregister()));
      return;
    }
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        const urls = performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((url) => url.includes("/_next/static/"));
        registration.active?.postMessage({ type: "cache-urls", urls });
      })
      .catch(() => {
        // Without it the page still works; it just can't open with no signal.
      });
  }, []);

  const stops = useMemo(
    () =>
      withQueuedUpdates(run.stops, queue, me).sort((a, b) =>
        compareRoute(a.customerName, b.customerName)
      ),
    [run.stops, queue, me]
  );
  const waitingKeys = new Set(queue.map((queued) => queued.update.groupKey));
  const waitingHere = queue.filter((queued) => run.stops.some((stop) => stop.key === queued.update.groupKey)).length;

  const notDelivered = stops.filter((stop) => stop.deliveryStatus !== "Delivered");
  const mine = notDelivered.filter((stop) => stop.claimedBy === me);
  const available = notDelivered.filter((stop) => !stop.claimedBy);
  const withOthers = notDelivered.filter((stop) => stop.claimedBy && stop.claimedBy !== me);
  const done = stops.filter((stop) => stop.deliveryStatus === "Delivered");
  const toCollect = stops
    .filter((stop) => stop.paymentStatus !== "Paid")
    .reduce((sum, stop) => sum + stop.total, 0);

  const runnerName = (email: string | null) => (email ? (run.runnerNames[email] ?? email) : "");

  function renderList(list: DeliveryStop[], empty: string) {
    if (list.length === 0) {
      return empty ? <p className="px-1 py-6 text-center text-sm text-brand-brown-light">{empty}</p> : null;
    }
    let lastCode = "";
    return (
      <div className="space-y-3">
        {list.map((stop) => {
          const { code } = parseUnit(stop.customerName);
          const heading = code !== lastCode ? (BUILDING_BY_CODE.get(code) ?? code) : null;
          lastCode = code;
          return (
            <div key={stop.key} className="space-y-3">
              {heading && (
                <h3 className="px-1 pt-2 text-xs font-semibold uppercase tracking-wide text-brand-brown-light">
                  {heading}
                </h3>
              )}
              <StopCard
                stop={stop}
                me={me}
                waiting={waitingKeys.has(stop.key)}
                runnerName={runnerName}
                onUpdate={(update) => deliverySync.enqueue(date, { groupKey: stop.key, ...update })}
              />
            </div>
          );
        })}
      </div>
    );
  }

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "mine", label: "My basket", count: mine.length },
    { id: "available", label: "Available", count: available.length },
    { id: "done", label: "Done", count: done.length },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={`/deliveries?date=${previousDate}`}
          aria-label="Previous day"
          className="rounded-md border border-brand-tan p-2 text-brand-brown hover:bg-brand-cream"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <input
          type="date"
          value={date}
          onChange={(e) => e.target.value && router.push(`/deliveries?date=${e.target.value}`)}
          aria-label="Delivery date"
          className="rounded-md border border-brand-tan px-3 py-2 text-sm"
        />
        <Link
          href={`/deliveries?date=${nextDate}`}
          aria-label="Next day"
          className="rounded-md border border-brand-tan p-2 text-brand-brown hover:bg-brand-cream"
        >
          <ChevronRight className="h-4 w-4" />
        </Link>
        {!isToday && (
          <Link
            href={`/deliveries?date=${todayDate}`}
            className="rounded-md border border-brand-tan px-3 py-2 text-sm font-medium text-brand-brown hover:bg-brand-cream"
          >
            Today
          </Link>
        )}
      </div>

      <SyncBar
        status={status}
        waiting={queue.length}
        waitingHere={waitingHere}
        lastSync={run.loadedAt}
        onSync={() => void deliverySync.sync(date)}
      />

      <div className="rounded-xl border border-brand-tan bg-white px-4 py-3 text-sm text-brand-brown shadow-sm">
        <span className="font-semibold">
          {done.length} of {stops.length}
        </span>{" "}
        delivered · <span className="font-semibold">{formatMoney(toCollect)}</span> still to collect
      </div>

      <div className="sticky top-0 z-10 -mx-1 flex gap-1 bg-neutral-50 px-1 py-1" role="tablist">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`flex-1 rounded-md px-3 py-2 text-sm font-medium ${
              tab === item.id
                ? "bg-brand-red text-white"
                : "border border-brand-tan bg-white text-brand-brown hover:bg-brand-cream"
            }`}
          >
            {item.label} ({item.count})
          </button>
        ))}
      </div>

      {tab === "mine" &&
        renderList(mine, "Your basket is empty — take orders from Available as you pack them.")}
      {tab === "available" && (
        <>
          {renderList(available, "Nothing left to take.")}
          {withOthers.length > 0 && (
            <div className="space-y-3 pt-2">
              <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-brand-brown-light">
                In someone else&apos;s basket
              </h3>
              {renderList(withOthers, "")}
            </div>
          )}
        </>
      )}
      {tab === "done" && renderList(done, "Nothing delivered yet.")}
    </div>
  );
}

function SyncBar({
  status,
  waiting,
  waitingHere,
  lastSync,
  onSync,
}: {
  status: SyncStatus;
  waiting: number;
  waitingHere: number;
  lastSync: number;
  onSync: () => void;
}) {
  const changes = (n: number) => `${n} change${n === 1 ? "" : "s"}`;
  let tone = "border-emerald-200 bg-emerald-50 text-emerald-800";
  let message = `Up to date · synced ${timeAgo(lastSync)}`;
  if (status === "signed-out") {
    tone = "border-red-300 bg-red-50 text-red-800";
    message = `Signed out — ${waiting ? `${changes(waiting)} kept on this phone. ` : ""}Sign in again to sync.`;
  } else if (status === "offline") {
    tone = "border-amber-300 bg-amber-50 text-amber-900";
    message = waiting
      ? `No signal — ${changes(waiting)} saved on this phone, will sync when you're back online.`
      : `No signal — showing the list from ${timeAgo(lastSync)}. Taps are saved on this phone.`;
  } else if (status === "syncing" || waiting > 0) {
    tone = "border-amber-200 bg-amber-50 text-amber-900";
    message = `Syncing ${changes(waiting)}…`;
  }
  return (
    <div className={`flex items-center gap-3 rounded-xl border px-4 py-2.5 text-sm ${tone}`}>
      {status === "offline" && <CloudOff className="h-4 w-4 shrink-0" />}
      <p className="min-w-0 flex-1">
        {message}
        {waiting > waitingHere && status !== "signed-out" && (
          <span className="block text-xs opacity-80">Includes changes made on another day&apos;s run.</span>
        )}
      </p>
      {status === "signed-out" ? (
        <a href="/login" className="shrink-0 font-semibold underline">
          Sign in
        </a>
      ) : (
        <button
          type="button"
          onClick={onSync}
          className="flex shrink-0 items-center gap-1 font-semibold hover:underline"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${status === "syncing" ? "animate-spin" : ""}`} />
          Sync now
        </button>
      )}
    </div>
  );
}

function StopCard({
  stop,
  me,
  waiting,
  runnerName,
  onUpdate,
}: {
  stop: DeliveryStop;
  me: string;
  waiting: boolean;
  runnerName: (email: string | null) => string;
  onUpdate: (update: Omit<DeliveryUpdate, "groupKey">) => void;
}) {
  const [editingNote, setEditingNote] = useState(false);
  const [note, setNote] = useState(stop.deliveryNote);
  const isMine = stop.claimedBy === me;
  const isOthers = !!stop.claimedBy && !isMine;
  const delivered = stop.deliveryStatus === "Delivered";
  const paid = stop.paymentStatus === "Paid";
  const unit = stop.customerName;

  return (
    <div
      className={`rounded-xl border bg-white p-4 shadow-sm ${
        isOthers ? "border-brand-tan/60 opacity-70" : "border-brand-tan"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-lg font-semibold text-brand-brown">
            {unit}
            {floorLabel(unit) && (
              <span className="ml-2 text-xs font-normal text-brand-brown-light">{floorLabel(unit)}</span>
            )}
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
            <span
              className={`rounded-full px-2 py-0.5 font-medium ${
                delivered
                  ? "bg-emerald-100 text-emerald-700"
                  : stop.deliveryStatus === "For dispatch"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-neutral-200 text-neutral-600"
              }`}
            >
              {stop.deliveryStatus}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 font-medium ${
                paid ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
              }`}
            >
              {paid ? `Paid · ${stop.paymentMode}` : "Unpaid"}
            </span>
            {isOthers && (
              <span className="rounded-full bg-brand-cream px-2 py-0.5 font-medium text-brand-brown">
                With {runnerName(stop.claimedBy)}
              </span>
            )}
            {waiting && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                Waiting to sync
              </span>
            )}
          </div>
        </div>
        <p className="text-right text-base font-semibold text-brand-brown">{formatMoney(stop.total)}</p>
      </div>

      <ul className="mt-3 space-y-0.5 text-sm text-brand-brown">
        {stop.items.map((item, i) => (
          <li key={i}>
            {item.quantity}× {item.name}
            {item.isSale && <span className="ml-1 text-xs text-brand-red">(Sale)</span>}
          </li>
        ))}
      </ul>

      {editingNote ? (
        <div className="mt-3 flex gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Left at lobby, will pay later"
            className="min-w-0 flex-1 rounded-md border border-brand-tan px-3 py-2 text-sm"
            autoFocus
          />
          <button
            type="button"
            onClick={() => {
              onUpdate({ deliveryNote: note });
              setEditingNote(false);
            }}
            className="rounded-md bg-brand-red px-3 py-2 text-sm font-medium text-white"
          >
            Save
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setNote(stop.deliveryNote);
            setEditingNote(true);
          }}
          className="mt-3 block text-left text-sm italic text-brand-brown-light hover:text-brand-red"
        >
          {stop.deliveryNote ? `Note: ${stop.deliveryNote}` : "+ Add note"}
        </button>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {!delivered && !stop.claimedBy && (
          <button
            type="button"
            onClick={() => onUpdate({ basket: "take" })}
            className="flex-1 rounded-md bg-brand-red px-4 py-3 text-sm font-semibold text-white"
          >
            Take
          </button>
        )}
        {!delivered && !isOthers && (
          <button
            type="button"
            onClick={() => onUpdate({ deliveryStatus: "Delivered" })}
            className="flex-1 rounded-md bg-emerald-600 px-4 py-3 text-sm font-semibold text-white"
          >
            Delivered
          </button>
        )}
        {!paid && !isOthers && (
          <button
            type="button"
            onClick={() => onUpdate({ paymentStatus: "Paid" })}
            className="flex-1 rounded-md border border-emerald-600 px-4 py-3 text-sm font-semibold text-emerald-700"
          >
            Paid
          </button>
        )}
        {!isOthers && (
          <select
            value={stop.paymentMode}
            onChange={(e) => onUpdate({ paymentMode: e.target.value })}
            aria-label={`Mode of payment for ${unit}`}
            className="rounded-md border border-brand-tan px-3 py-2 text-sm text-brand-brown"
          >
            {PAYMENT_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {mode}
              </option>
            ))}
          </select>
        )}
      </div>

      {!isOthers && (isMine || delivered || paid) && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {isMine && !delivered && (
            <button
              type="button"
              onClick={() => onUpdate({ basket: "release" })}
              className="text-brand-brown-light hover:text-brand-red"
            >
              Put back (not in my basket)
            </button>
          )}
          {delivered && (
            <button
              type="button"
              onClick={() => onUpdate({ deliveryStatus: "For dispatch", undo: true })}
              className="text-brand-brown-light hover:text-brand-red"
            >
              Undo delivered
            </button>
          )}
          {paid && (
            <button
              type="button"
              onClick={() => onUpdate({ paymentStatus: "Unpaid", undo: true })}
              className="text-brand-brown-light hover:text-brand-red"
            >
              Undo paid
            </button>
          )}
        </div>
      )}
    </div>
  );
}
