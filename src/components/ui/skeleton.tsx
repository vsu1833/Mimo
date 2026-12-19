import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      aria-hidden
      className={cn("animate-shimmer rounded-control bg-surface-muted", className)}
      {...props}
    />
  );
}

const cardAspects = [
  "aspect-[4/5]",
  "aspect-[4/3]",
  "aspect-[2/3]",
  "aspect-square",
  "aspect-[4/3]",
  "aspect-[4/5]",
];

export function CardSkeleton({ aspect = "aspect-[4/3]" }: { aspect?: string }) {
  return (
    <div className="break-inside-avoid pb-5">
      <Skeleton className={cn("w-full rounded-card", aspect)} />
      <Skeleton className="mt-3 h-4 w-3/4" />
      <Skeleton className="mt-2 h-3 w-1/3" />
    </div>
  );
}

/** Masonry-shaped placeholder that roughly matches the real card grid. */
export function ContentGridSkeleton({ count = 10 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading content"
      className="columns-2 gap-3.5 sm:gap-4 md:columns-3 lg:columns-4 lg:gap-5 xl:columns-5"
    >
      {Array.from({ length: count }, (_, i) => (
        <CardSkeleton key={i} aspect={cardAspects[i % cardAspects.length]} />
      ))}
    </div>
  );
}
