"use client";

import type {
  DeliveryStop,
  DeliveryUpdate,
  DeliveryUpdateResult,
  QueuedUpdate,
} from "@/lib/delivery-offline";

// The Delivery run's offline storage and syncing, kept outside React so the
// page simply subscribes to it (useSyncExternalStore).
//
// - Waiting changes live in localStorage, so they survive closing or
//   reloading the tab with no signal.
// - The last copy of each day's run is kept there too, for opening offline.
// - sync() sends waiting changes, then fetches a fresh copy. Any network
//   failure leaves everything saved for the next try.

export type Run = { stops: DeliveryStop[]; runnerNames: Record<string, string>; loadedAt: number };
export type SyncStatus = "online" | "offline" | "syncing" | "signed-out";

type Actions = {
  apply: (updates: DeliveryUpdate[]) => Promise<DeliveryUpdateResult[] | { signedOut: true }>;
  load: (date: string) => Promise<Run | { signedOut: true }>;
  notify: (message: string) => void;
};

export type SyncState = {
  queue: QueuedUpdate[];
  status: SyncStatus;
  runs: Record<string, Run>;
};

const QUEUE_KEY = "samones:delivery-queue";
const runKey = (date: string) => `samones:delivery-run:${date}`;

// localStorage can be unavailable (private mode, blocked storage) — the page
// then still works online, just without the offline copy.
function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked — changes still apply on screen and sync if online.
  }
}

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const SERVER_STATE: SyncState = { queue: [], status: "online", runs: {} };
let state: SyncState = SERVER_STATE;
let loaded = false;
let actions: Actions | null = null;
let syncing = false;
const listeners = new Set<() => void>();

function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

// Reads what this phone saved, the first time anything needs it.
function ensureLoaded() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  state = { ...state, queue: readJson<QueuedUpdate[]>(QUEUE_KEY, []) };
}

export const deliverySync = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    // Another tab on this phone changed the waiting list.
    const onStorage = (event: StorageEvent) => {
      if (event.key === QUEUE_KEY) setState({ queue: readJson<QueuedUpdate[]>(QUEUE_KEY, []) });
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  },
  getSnapshot(): SyncState {
    ensureLoaded();
    return state;
  },
  getServerSnapshot(): SyncState {
    return SERVER_STATE;
  },

  configure(next: Actions) {
    actions = next;
  },

  // The page's own copy of a day (from the server render) vs what this phone
  // saved: keep whichever is newer, so opening offline shows the latest.
  seed(date: string, run: Run) {
    ensureLoaded();
    const saved = state.runs[date] ?? readJson<Run | null>(runKey(date), null);
    const newest = saved && saved.loadedAt > run.loadedAt ? saved : run;
    writeJson(runKey(date), newest);
    setState({ runs: { ...state.runs, [date]: newest } });
  },

  enqueue(date: string, update: DeliveryUpdate) {
    ensureLoaded();
    const queue = [...state.queue, { id: newId(), at: Date.now(), update }];
    writeJson(QUEUE_KEY, queue);
    setState({ queue });
    void deliverySync.sync(date);
  },

  setOffline() {
    setState({ status: "offline" });
  },

  async sync(date: string) {
    if (syncing || !actions) return;
    ensureLoaded();
    syncing = true;
    const pending = state.queue;
    if (pending.length > 0) setState({ status: "syncing" });
    try {
      if (pending.length > 0) {
        const results = await actions.apply(pending.map((queued) => queued.update));
        if ("signedOut" in results) {
          setState({ status: "signed-out" });
          return;
        }
        // Remove what was sent (keeping anything tapped while sending).
        const sent = new Set(pending.map((queued) => queued.id));
        const queue = state.queue.filter((queued) => !sent.has(queued.id));
        writeJson(QUEUE_KEY, queue);
        setState({ queue });
        // Changes the server refused (e.g. someone else took it first).
        const stops = Object.values(state.runs).flatMap((run) => run.stops);
        for (const result of results) {
          if (!result.ok) {
            const unit = stops.find((stop) => stop.key === result.groupKey)?.customerName;
            actions.notify(`${unit ?? "An order"}: ${result.message ?? "not saved"}`);
          }
        }
      }
      const fresh = await actions.load(date);
      if ("signedOut" in fresh) {
        setState({ status: "signed-out" });
        return;
      }
      writeJson(runKey(date), fresh);
      setState({ runs: { ...state.runs, [date]: fresh }, status: "online" });
    } catch {
      // No signal (or the server can't be reached) — try again later.
      setState({ status: "offline" });
    } finally {
      syncing = false;
    }
    // Changes tapped while this sync was sending go right away.
    if (state.status === "online" && state.queue.length > 0) void deliverySync.sync(date);
  },
};
