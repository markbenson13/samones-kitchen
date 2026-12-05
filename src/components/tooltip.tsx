"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Small explanation shown next to a value — on hover with a mouse, on tap on
// a phone (where the browser's own `title` hint never appears), and on
// keyboard focus. Rendered into <body> with fixed positioning, so it isn't
// clipped by scrolling tables; it flips below its trigger near the top of the
// screen and stays inside the screen's width.

const GAP = 8;
const MAX_WIDTH = 280;
const EDGE = 8;

export function Tooltip({
  content,
  children,
  className = "",
}: {
  content: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  const triggerRef = useRef<HTMLSpanElement>(null);
  const lastPointer = useRef<string>("mouse");
  const [position, setPosition] = useState<{ left: number; top: number; below: boolean } | null>(
    null
  );

  function open() {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const half = Math.min(MAX_WIDTH, window.innerWidth - EDGE * 2) / 2;
    const center = rect.left + rect.width / 2;
    const left = Math.min(Math.max(center, EDGE + half), window.innerWidth - EDGE - half);
    // Not enough room above (e.g. right under a sticky table header): show below.
    const below = rect.top < 96;
    setPosition({ left, top: below ? rect.bottom + GAP : rect.top - GAP, below });
  }
  const close = () => setPosition(null);

  // A tap anywhere else, scrolling, or resizing closes it.
  useEffect(() => {
    if (!position) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!triggerRef.current?.contains(event.target as Node)) close();
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [position]);

  return (
    <span
      ref={triggerRef}
      tabIndex={0}
      aria-describedby={position ? id : undefined}
      onPointerDown={(event) => {
        lastPointer.current = event.pointerType;
      }}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") open();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") close();
      }}
      // Touch: tap to open, tap again to close (mouse is handled by hover).
      onClick={() => {
        if (lastPointer.current !== "mouse") {
          if (position) close();
          else open();
        }
      }}
      onFocus={open}
      onBlur={close}
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
      className={`cursor-help rounded-sm underline decoration-dotted decoration-1 underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-brand-red/40 ${className}`}
    >
      {children}
      {position &&
        createPortal(
          <span
            id={id}
            role="tooltip"
            style={{
              position: "fixed",
              left: position.left,
              top: position.top,
              maxWidth: MAX_WIDTH,
              transform: `translate(-50%, ${position.below ? "0" : "-100%"})`,
            }}
            className="pointer-events-none z-50 block w-max rounded-md bg-brand-brown px-3 py-2 text-left text-xs font-normal leading-snug text-white shadow-lg"
          >
            {content}
          </span>,
          document.body
        )}
    </span>
  );
}
