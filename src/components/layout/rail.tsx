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
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn(
        "relative -mx-4 scrollbar-none flex snap-x snap-mandatory scroll-px-4 items-start gap-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:scroll-px-6 sm:gap-5 sm:px-6 lg:-mx-8 lg:scroll-px-8 lg:px-8 [&>*]:shrink-0 [&>*]:snap-start",
        className,
      )}
    >
      {children}
    </div>
  );
}
