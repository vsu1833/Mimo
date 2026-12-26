"use client";

import { Ellipsis } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { IconButton } from "@/components/ui/button";
import { DropdownMenu, type MenuEntry } from "@/components/ui/menu";
import { wholeCard } from "@/components/ui/whole-card";
import { StatusBadge } from "./guide-parts";

/** One of the owner's own maps, leading to its editor. */
export function ManageTile({
  title,
  href,
  live,
  cover,
  menu,
  facts,
  children,
}: {
  title: string;
  href: string;
  live: boolean;
  cover: ReactNode;
  menu: MenuEntry[];
  facts: ReactNode;
  /** What needs their attention, or where it came from. */
  children?: ReactNode;
}) {
  return (
    <li className="relative min-w-0">
      <div className="relative">
        {cover}
        <span className="absolute top-2 left-2">
          <StatusBadge live={live} over />
        </span>
      </div>
      <div className="flex items-start gap-1 pt-2.5">
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-sm leading-snug font-medium break-words text-ink">
            <Link href={href as Route} className={wholeCard}>
              {title}
            </Link>
          </h2>
          <p className="mt-0.5 text-[0.8125rem] break-words text-ink-muted">{facts}</p>
          {children}
        </div>
        <DropdownMenu
          label={`Options for ${title}`}
          items={menu}
          className="relative z-10 -mt-1.5 -mr-1.5 shrink-0"
          renderTrigger={(props) => (
            <IconButton {...props} label={`Options for ${title}`} size="sm">
              <Ellipsis aria-hidden />
            </IconButton>
          )}
        />
      </div>
    </li>
  );
}

/** A line under a tile, with a small icon. */
export function TileNote({
  icon: Icon,
  tone,
  children,
}: {
  icon: typeof Ellipsis;
  tone?: "warning";
  children: ReactNode;
}) {
  return (
    <p
      className={`mt-1 flex items-start gap-1.5 text-[0.8125rem] ${tone === "warning" ? "text-warning" : "text-ink-muted"}`}
    >
      <Icon className="mt-[0.1875rem] size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}
