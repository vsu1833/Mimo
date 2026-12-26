import { Photo } from "@/components/ui/photo";
import { itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { cn } from "@/lib/utils";

/** The small picture of something in a list to choose from. */
export function RecommendationThumb({
  type,
  src,
  className,
}: {
  type: ItemType;
  src?: string | null;
  className?: string;
}) {
  const Icon = itemTypeMeta[type].icon;
  return (
    <span
      className={cn(
        "relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-control bg-surface-muted text-ink-subtle",
        className,
      )}
    >
      <Photo
        src={src}
        fill
        sizes="64px"
        className="object-cover"
        instead={<Icon className="size-4" aria-hidden />}
      />
    </span>
  );
}
