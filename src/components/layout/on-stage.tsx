import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Something to look at on a stage: whole, and as large as its shape allows
 * there, with round corners.
 */
export function OnStage({
  ratio,
  widest,
  className,
  children,
}: {
  /** Width by height. */
  ratio: number;
  /** For what isn't worth showing larger, like a small picture. */
  widest?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative stage-fit shrink-0 overflow-hidden rounded-panel bg-surface-muted",
        className,
      )}
      style={{ "--ratio": ratio, ...(widest && { "--widest": widest }) } as CSSProperties}
    >
      {children}
    </div>
  );
}

/** A line around a picture that ends where the page's own color begins. */
export function PictureEdge() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-black/[0.06] ring-inset dark:ring-white/[0.08]"
    />
  );
}
