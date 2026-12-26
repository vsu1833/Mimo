import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { LinkPending } from "./link-pending";
import { ScrollRow } from "./scroll-row";

export interface TabLink {
  href: string;
  label: string;
  active: boolean;
  count?: ReactNode;
}

/** The same row of words as `Tabs`, where every tab is an address of its own. */
export function TabLinks({
  label,
  items,
  className,
}: {
  /** Accessible name of the row. */
  label: string;
  items: TabLink[];
  className?: string;
}) {
  return (
    <ScrollRow
      as="nav"
      aria-label={label}
      className={cn("group/tabs -mx-4 gap-6 border-b border-line px-4 sm:mx-0 sm:px-0", className)}
    >
      {items.map((item) => (
        <Link
          key={item.label}
          href={item.href as Route}
          scroll={false}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 py-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-100 has-data-pending:border-ink! has-data-pending:text-ink!",
            item.active
              ? "border-ink text-ink group-has-data-pending/tabs:border-transparent group-has-data-pending/tabs:text-ink-muted"
              : "border-transparent text-ink-muted hover:text-ink",
          )}
        >
          {item.label}
          {item.count !== undefined ? (
            <span className="text-xs text-ink-subtle tabular-nums">{item.count}</span>
          ) : null}
          <LinkPending />
        </Link>
      ))}
    </ScrollRow>
  );
}
