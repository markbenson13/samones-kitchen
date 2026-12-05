// Shared classes for a data table whose header row stays pinned while
// scrolling.
//
// A sticky header sticks to its nearest scroll container. Tables need
// horizontal scroll on phones, which makes their wrapper that container,
// so the wrapper also scrolls vertically, capped at the viewport height.
// Once the page brings the table into view, scrolling keeps the header
// pinned at the top, and the page takes over again at either end (scroll
// chaining). The extra 3rem on mobile clears the fixed menu button.
export const STICKY_TABLE_WRAPPER =
  "max-h-[calc(100dvh-5rem)] overflow-auto md:max-h-[calc(100dvh-2rem)]";

// The 1px inset shadow stands in for the bottom border, which would
// otherwise scroll away with the rows under a sticky header.
export const STICKY_THEAD =
  "sticky top-0 z-20 bg-brand-cream text-xs uppercase text-brand-brown-light shadow-[0_1px_0_0_var(--color-brand-tan)]";
