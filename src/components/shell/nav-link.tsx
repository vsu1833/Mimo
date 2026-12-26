"use client";

import Link from "next/link";
import { useLinkStatus } from "next/link";
import type { ReactNode } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { NavItem } from "./navigation";

/** Lights up as soon as it's clicked, before the page has arrived. */
function Lit({ active, children }: { active: boolean; children: (on: boolean) => ReactNode }) {
  const { pending } = useLinkStatus();
  const on = active || pending;
  return (
    <>
      <span
        aria-hidden
        className={cn(
          "absolute top-1/2 left-1/2 size-10 -translate-1/2 rounded-control transition-colors duration-100 group-focus-visible/nav:outline-2 group-focus-visible/nav:outline-ink",
          on ? "bg-ink/[0.07]" : "group-hover/nav:bg-ink/[0.035]",
        )}
      />
      {children(on)}
    </>
  );
}

/**
 * A page in the sidebar: a mark, and its name beside it on hover and focus. The
 * link is as wide as the sidebar and leaves no gaps, so it's easy to hit.
 */
export function RailLink({
  href,
  label,
  active,
  className,
  children,
}: Pick<NavItem, "href" | "label"> & {
  active: boolean;
  className: string;
  children: (on: boolean) => ReactNode;
}) {
  return (
    <Tooltip label={label} side="right" className={cn("w-full", className)}>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className="group/nav relative flex w-full items-center justify-center outline-none"
      >
        <Lit active={active}>{children}</Lit>
        <span className="sr-only">{label}</span>
      </Link>
    </Tooltip>
  );
}

/** One of the sidebar's icons. */
export function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <li className="flex">
      <RailLink href={item.href} label={item.label} active={active} className="h-12 short:h-9">
        {(on) => (
          <Icon
            className={cn(
              "relative size-5 transition-colors duration-100",
              on ? "text-ink" : "text-ink-muted group-hover/nav:text-ink",
            )}
            strokeWidth={on ? 2 : 1.75}
            aria-hidden
          />
        )}
      </RailLink>
    </li>
  );
}
