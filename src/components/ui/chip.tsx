import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const chipBase =
  "inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[0.8125rem] font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-150 [&_svg]:size-3.5";
const chipIdle = "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink";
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

/** Navigation chip (e.g. Library sections on small screens). */
export function ChipLink({
  active = false,
  className,
  ...props
}: ComponentProps<typeof Link> & { active?: boolean }) {
  return (
    <Link
      aria-current={active ? "page" : undefined}
      className={cn(chipBase, active ? chipActive : chipIdle, className)}
      {...props}
    />
  );
}
