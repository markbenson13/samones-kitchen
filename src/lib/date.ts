// Local calendar date (not UTC) so the date picker defaults to "today" as the
// shop owner sees it, regardless of server timezone.
export function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Sale/MarketCost `date` values are date-only inputs, stored as UTC midnight
// (`new Date("YYYY-MM-DD")` parses as UTC). Range math/grouping/formatting
// must stay in UTC too, or entries drift to the wrong day for any server
// timezone ahead of UTC.
export function utcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// "2026-12-05" + 1 -> "2026-12-06", on date-only keys (UTC, so no
// daylight-saving or local-timezone surprises).
export function addDaysToKey(key: string, days: number): string {
  const date = new Date(key);
  date.setUTCDate(date.getUTCDate() + days);
  return utcDateKey(date);
}

// Whole days from one date-only key to another: ("2026-12-02", "2026-12-05") -> 3.
export function daysBetweenKeys(from: string, to: string): number {
  return Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000);
}

// Short day label for a date-only key: "Fri, Dec 5".
export function formatShortDay(key: string): string {
  return new Date(key).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatGroupDate(date: Date): string {
  const weekday = date.toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
  const monthDay = date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  return `${monthDay} — ${weekday}`;
}

export function formatRangeDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Parses a <input type="date"> value (or blank, for a fresh form) into a
// Date, throwing instead of silently producing an Invalid Date if the string
// doesn't parse — a malformed value fails the action clearly (as a toast)
// rather than writing an unparseable date into a row.
export function parseDateInput(dateStr: string): Date {
  if (!dateStr) return new Date();
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) throw new Error("Invalid date");
  return date;
}
