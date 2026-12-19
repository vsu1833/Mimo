import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const sides = {
  top: "bottom-full left-1/2 mb-2 -translate-x-1/2",
  bottom: "top-full left-1/2 mt-2 -translate-x-1/2",
  right: "left-full top-1/2 ml-3 -translate-y-1/2",
} as const;

/**
 * Lightweight CSS tooltip shown on hover and keyboard focus. It is visual
 * only: the wrapped control must carry its own accessible name (e.g. the
 * `label` of IconButton), so the tooltip is hidden from assistive tech.
 */
export function Tooltip({
  label,
  side = "top",
  className,
  tooltipClassName,
  children,
}: {
  label: ReactNode;
  side?: keyof typeof sides;
  className?: string;
  /** Extra classes for the bubble, e.g. to show it only at some breakpoints. */
  tooltipClassName?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn("group/tooltip relative inline-flex", className)}>
      {children}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute z-50 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-canvas opacity-0 shadow-2 transition-all delay-0 duration-150 group-focus-within/tooltip:opacity-100 group-hover/tooltip:opacity-100 group-hover/tooltip:delay-150 dark:border dark:border-line-strong dark:bg-surface-raised dark:text-ink",
          sides[side],
          tooltipClassName,
        )}
      >
        {label}
      </span>
    </span>
  );
}
