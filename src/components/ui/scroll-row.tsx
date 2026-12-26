"use client";

import { useEffect, useLayoutEffect, useRef, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** What marks the chosen tab or chip of a row. */
const CHOSEN = "[aria-current='page'], [aria-selected='true'], [aria-pressed='true']";

/** Room beside the chosen one, so that its neighbour peeks out and the row clearly goes on. */
const PEEK = 44;

/**
 * How far along a row has to be for one of its items to be in sight. It stays
 * where it is if the item already is.
 */
export function rowOffset(
  row: { at: number; width: number },
  item: { left: number; right: number },
) {
  const before = Math.max(0, item.left - PEEK);
  const fits = item.right - item.left + 2 * PEEK <= row.width;
  if (!fits || before < row.at) return before;
  return Math.max(row.at, item.right + PEEK - row.width);
}

/** What was last brought into sight, and how wide the row was. */
interface Shown {
  chosen: Element | null;
  width: number;
}

function showChosen(row: HTMLElement | null, shown: Shown) {
  // Without a width it isn't on the screen yet, like a dialog that's about to open.
  if (!row?.clientWidth) return;
  const chosen = row.querySelector(CHOSEN);
  if (chosen === shown.chosen && row.clientWidth === shown.width) return;
  const another = shown.chosen !== null && chosen !== shown.chosen;
  shown.chosen = chosen;
  shown.width = row.clientWidth;
  if (!chosen) return;
  const start = row.getBoundingClientRect().left - row.scrollLeft;
  const box = chosen.getBoundingClientRect();
  row.scrollTo({
    left: rowOffset(
      { at: row.scrollLeft, width: row.clientWidth },
      { left: box.left - start, right: box.right - start },
    ),
    // Glides on to another one, unless the person prefers less motion.
    behavior: another ? "auto" : "instant",
  });
}

/**
 * Tabs or chips in one line, which scrolls sideways where they don't fit, as on
 * a phone. The chosen one is brought into sight when the row appears or gets
 * another width, and when another one is chosen. Otherwise the row stays where
 * it's been put.
 */
export function ScrollRow({
  as = "div",
  className,
  ...props
}: ComponentProps<"div"> & { as?: "div" | "nav" }) {
  const Row = as as "div";
  const rowRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef<Shown>({ chosen: null, width: 0 });

  useLayoutEffect(() => showChosen(rowRef.current, shownRef.current));

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const observer = new ResizeObserver(() => showChosen(row, shownRef.current));
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  return (
    <Row
      ref={rowRef}
      className={cn("scrollbar-none flex overflow-x-auto motion-safe:scroll-smooth", className)}
      {...props}
    />
  );
}
