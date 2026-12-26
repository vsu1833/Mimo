import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The name of a list and how much is in it, with what can be done to it beside. */
export function ListHeader({
  title,
  named = false,
  description,
  count,
  children,
}: {
  /** Left out inside a collection, which has a heading of its own. */
  title?: string;
  /** Says its name on a phone too, where there's no row of sections above it. */
  named?: boolean;
  description?: string;
  count?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1.5">
      <div className="flex min-w-0 items-baseline gap-2.5">
        {/* On a phone the row of sections above says where this is. */}
        {title ? (
          <h1 className={cn("text-display-md", !named && "max-md:sr-only")}>{title}</h1>
        ) : null}
        <div aria-live="polite" className="text-sm whitespace-nowrap text-ink-muted tabular-nums">
          {count}
        </div>
      </div>
      {children ? <div className="-mr-2 ml-auto flex items-center">{children}</div> : null}
      {description ? <p className="w-full text-sm text-ink-muted">{description}</p> : null}
    </div>
  );
}
