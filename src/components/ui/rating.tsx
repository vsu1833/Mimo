import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Read-only 5-star rating with fractional fill. Renders as a single labelled
 * image for screen readers.
 */
export function Rating({
  value,
  max = 5,
  size = "sm",
  showValue = false,
  className,
}: {
  value: number;
  max?: number;
  size?: "sm" | "md";
  showValue?: boolean;
  className?: string;
}) {
  const iconSize = size === "sm" ? "size-3.5" : "size-[1.125rem]";

  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span role="img" aria-label={`Rated ${value} out of ${max}`} className="flex gap-0.5">
        {Array.from({ length: max }, (_, i) => {
          const fill = Math.max(0, Math.min(1, value - i));
          return (
            <span key={i} className={cn("relative", iconSize)}>
              <Star
                className={cn("absolute inset-0 text-line-strong", iconSize)}
                fill="currentColor"
                strokeWidth={0}
              />
              {fill > 0 ? (
                <span
                  className="absolute inset-0 overflow-hidden"
                  style={{ width: `${fill * 100}%` }}
                >
                  <Star className={cn("text-star", iconSize)} fill="currentColor" strokeWidth={0} />
                </span>
              ) : null}
            </span>
          );
        })}
      </span>
      {showValue ? (
        <span className="text-xs font-medium text-ink-muted tabular-nums" aria-hidden>
          {value.toFixed(1)}
        </span>
      ) : null}
    </span>
  );
}

/** Compact "★ 4.8" variant for dense metadata rows. */
export function RatingPill({ value, className }: { value: number; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs font-medium text-ink tabular-nums",
        className,
      )}
      aria-label={`Rated ${value} out of 5`}
    >
      <Star className="size-3.5 text-star" fill="currentColor" strokeWidth={0} aria-hidden />
      <span aria-hidden>{value.toFixed(1)}</span>
    </span>
  );
}
