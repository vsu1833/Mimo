import Image from "next/image";
import { Badge } from "@/components/ui/badge";
import { RatingPill } from "@/components/ui/rating";
import { describeItem } from "@/features/content/content-meta";
import type { PlaceItem } from "@/features/content/types";
import { cn } from "@/lib/utils";

/** Place summary used in the map list and as the selected-pin preview. */
export function PlacePreviewCard({
  place,
  variant = "row",
  className,
}: {
  place: PlaceItem;
  variant?: "row" | "floating";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex gap-4",
        variant === "floating" && "rounded-panel border border-line bg-surface-raised p-3 shadow-3",
        className,
      )}
    >
      {place.image ? (
        <div
          className={cn(
            "relative shrink-0 overflow-hidden rounded-[0.875rem] bg-surface-muted",
            variant === "floating" ? "size-24" : "size-20",
          )}
        >
          <Image
            src={place.image.src}
            alt=""
            fill
            preload={variant === "floating"}
            sizes="96px"
            className="object-cover"
          />
        </div>
      ) : null}
      <div className="min-w-0 flex-1 py-0.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="truncate font-display text-xl leading-tight text-ink">{place.title}</h3>
          {place.rating ? <RatingPill value={place.rating} className="mt-1" /> : null}
        </div>
        <p className="mt-0.5 truncate text-[0.8125rem] text-ink-muted">
          {describeItem(place).join(" · ")}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Badge tone={place.status === "visited" ? "sage" : "accent"}>
            {place.status === "visited" ? "Visited" : "Want to go"}
          </Badge>
          {place.note && variant === "floating" ? (
            <p className="line-clamp-1 text-xs text-ink-muted italic">“{place.note}”</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
