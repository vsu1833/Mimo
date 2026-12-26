import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { LinkPending } from "./link-pending";

const chipBase =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[0.8125rem] font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-150 pointer-coarse:h-9 [&_svg]:size-3.5";
const chipIdle =
  "border-line-strong/80 bg-surface text-ink-muted hover:border-ink-subtle/60 hover:text-ink";
const chipActive = "border-ink bg-ink text-canvas";

/** Toggleable filter chip. */
export function Chip({
  active = false,
  className,
  ...props
}: ComponentProps<"button"> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(chipBase, active ? chipActive : chipIdle, className)}
      {...props}
    />
  );
}

/** Navigation chip. It fills in as soon as it's clicked, before its page is there. */
export function ChipLink({
  active = false,
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { active?: boolean }) {
  return (
    <Link
      aria-current={active ? "page" : undefined}
      className={cn(
        chipBase,
        active ? chipActive : chipIdle,
        "has-data-pending:border-ink has-data-pending:bg-ink has-data-pending:text-canvas",
        className,
      )}
      {...props}
    >
      {children}
      <LinkPending />
    </Link>
  );
}

/** How many things are behind a chip. */
export function ChipCount({
  label,
  children,
}: {
  /** Read out in place of the bare number: "12 maps". */
  label?: string;
  children: ReactNode;
}) {
  return (
    <span className="text-xs tabular-nums opacity-85">
      {label ? (
        <>
          <span aria-hidden>{children}</span>
          <span className="sr-only">{label}</span>
        </>
      ) : (
        children
      )}
    </span>
  );
}

/** Quiet text tab for long rows of sections or categories: words only, no outline. */
export function textTabClasses(active: boolean) {
  return cn(
    "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control px-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 pointer-coarse:h-9 [&_svg]:size-4",
    active
      ? "bg-surface-muted text-ink"
      : "text-ink-muted hover:bg-surface-muted/60 hover:text-ink",
  );
}
