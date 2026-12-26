"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ScrollRow } from "./scroll-row";

export interface TabItem {
  value: string;
  label: string;
  count?: number;
  content: ReactNode;
}

/** Accessible tabs (automatic activation, roving focus with arrow keys). */
export function Tabs({
  items,
  defaultValue,
  label,
  variant = "underline",
  className,
  listClassName,
}: {
  items: TabItem[];
  defaultValue?: string;
  /** Accessible name for the tab list. */
  label: string;
  variant?: "underline" | "pill";
  className?: string;
  listClassName?: string;
}) {
  const [active, setActive] = useState(defaultValue ?? items[0]?.value);
  const baseId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const last = items.length - 1;
    const next =
      event.key === "ArrowRight"
        ? index === last
          ? 0
          : index + 1
        : event.key === "ArrowLeft"
          ? index === 0
            ? last
            : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    setActive(items[next].value);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className={className}>
      <ScrollRow
        role="tablist"
        aria-label={label}
        className={cn(
          variant === "underline"
            ? "gap-6 border-b border-line"
            : "gap-0.5 rounded-control bg-surface-muted p-0.5",
          listClassName,
        )}
      >
        {items.map((item, index) => {
          const selected = item.value === active;
          return (
            <button
              key={item.value}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${item.value}`}
              aria-controls={`${baseId}-panel-${item.value}`}
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(item.value)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "flex shrink-0 items-center gap-2 text-sm font-medium whitespace-nowrap transition-colors",
                variant === "underline"
                  ? "-mb-px border-b-2 py-2.5 aria-selected:border-ink aria-selected:text-ink aria-[selected=false]:border-transparent aria-[selected=false]:text-ink-muted aria-[selected=false]:hover:text-ink"
                  : "h-8 rounded-[0.4rem] px-3 aria-selected:bg-surface-raised aria-selected:text-ink aria-selected:shadow-2 aria-[selected=false]:text-ink-muted aria-[selected=false]:hover:text-ink",
              )}
            >
              {item.label}
              {item.count !== undefined ? (
                <span className="text-xs text-ink-subtle tabular-nums">{item.count}</span>
              ) : null}
            </button>
          );
        })}
      </ScrollRow>
      {items.map((item) => (
        <div
          key={item.value}
          role="tabpanel"
          id={`${baseId}-panel-${item.value}`}
          aria-labelledby={`${baseId}-tab-${item.value}`}
          hidden={item.value !== active}
          tabIndex={0}
          className="pt-6 focus-visible:outline-none"
        >
          {item.value === active ? item.content : null}
        </div>
      ))}
    </div>
  );
}
