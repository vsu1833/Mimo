"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const GAP = 8;

/** The point the bubble hangs from, and which part of the bubble goes there. */
const sides = {
  top: {
    point: (box: DOMRect) => [box.left + box.width / 2, box.top - GAP],
    className: "-translate-x-1/2 -translate-y-full",
  },
  bottom: {
    point: (box: DOMRect) => [box.left + box.width / 2, box.bottom + GAP],
    className: "-translate-x-1/2",
  },
  right: {
    point: (box: DOMRect) => [box.right + GAP, box.top + box.height / 2],
    className: "-translate-y-1/2",
  },
} as const;

/**
 * A few words beside a control while the pointer or the keyboard is on it, or
 * a finger rests on it. Visual only: the control must carry its own accessible
 * name (e.g. the `label` of IconButton), so this is hidden from assistive tech.
 * Placed against the window, so no scrolling area around the control cuts it off.
 */
export function Tooltip({
  label,
  side = "top",
  className,
  children,
}: {
  label: ReactNode;
  side?: keyof typeof sides;
  className?: string;
  children: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  const control = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const hide = () => setShown(false);

  useEffect(() => {
    if (!shown) return;
    const place = () => {
      if (!control.current || !bubble.current) return;
      const [left, top] = sides[side].point(control.current.getBoundingClientRect());
      bubble.current.style.left = `${left}px`;
      bubble.current.style.top = `${top}px`;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShown(false);
    };
    place();
    window.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [shown, side]);

  return (
    <span
      ref={control}
      className={cn("inline-flex", className)}
      onPointerEnter={() => setShown(true)}
      onPointerLeave={hide}
      onFocus={(event) => setShown(event.target.matches(":focus-visible"))}
      onBlur={hide}
      onClick={hide}
    >
      {children}
      {shown ? (
        <span
          ref={bubble}
          aria-hidden
          className={cn(
            "pointer-events-none fixed z-50 animate-tooltip-in rounded-md bg-ink px-2 py-1 text-xs font-medium whitespace-nowrap text-canvas shadow-2 dark:border dark:border-line-strong dark:bg-surface-raised dark:text-ink",
            sides[side].className,
          )}
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}
