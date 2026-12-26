import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Horizontal, snap-scrolling row that bleeds to the page edges. Children
 * should set their own width (e.g. `w-60`).
 */
export function Rail({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      tabIndex={0}
      className={cn(
        "relative -mx-4 scrollbar-none flex snap-x snap-mandatory scroll-px-4 items-start gap-3 overflow-x-auto px-4 pb-2 sm:-mx-5 sm:scroll-px-5 sm:px-5 [&>*]:shrink-0 [&>*]:snap-start",
        className,
      )}
    >
      {children}
    </div>
  );
}
