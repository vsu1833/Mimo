import { Bookmark } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { CardGridSkeleton } from "@/components/ui/card-grid";
import { Photo } from "@/components/ui/photo";
import { wholeCard } from "@/components/ui/whole-card";
import { CardAuthor } from "@/features/guides/components/guide-card";
import { formatCount, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { mapCategoryMeta } from "../categories";
import { mapImage, mapPath, type MapSummary } from "../types";

/** Contour lines, for maps without a picture. */
function Contours() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 400 300"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 size-full text-ink/10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path d="M-20 214c60-40 98 22 158-8s52-104 128-112 96 46 170 14" />
      <path d="M-20 244c70-34 112 22 176-8s58-98 122-104 88 42 158 20" />
      <path d="M-20 182c48-42 84 14 138-14S178 52 260 44s104 48 176 8" />
      <path d="M-20 278c84-30 132 18 200-10s62-86 112-90 74 36 144 26" />
      <path d="M-20 146c38-38 72 4 118-20S158 12 252 2" />
      <path d="M236 178c10-24 50-34 72-20s14 46-12 54-68-14-60-34Z" />
      <path d="M254 180c6-12 28-18 40-10s8 24-6 28-38-6-34-18Z" />
    </svg>
  );
}

/** A map's picture, landscape like an open guidebook. */
export function MapCover({
  map,
  priority,
  className,
}: {
  map: Pick<MapSummary, "cover" | "previews">;
  priority?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative aspect-[4/3] overflow-hidden rounded-card bg-surface-muted",
        className,
      )}
    >
      <Photo
        src={mapImage(map)?.src}
        fill
        sizes="(min-width: 1024px) 24vw, 48vw"
        preload={priority}
        className="object-cover"
        instead={<Contours />}
      />
    </div>
  );
}

/** What a map is of and where: "Food and Cafés · Portugal · 3 places". */
export function mapFacts(map: Pick<MapSummary, "category" | "destination" | "count">) {
  return [mapCategoryMeta[map.category].label, map.destination, pluralize(map.count, "place")]
    .filter(Boolean)
    .join(" · ");
}

/** A public map among others. */
export function MapCard({
  map,
  showAuthor = true,
  priority,
  className,
}: {
  map: MapSummary;
  showAuthor?: boolean;
  priority?: boolean;
  className?: string;
}) {
  const saves = map.saves ? (
    <span className="inline-flex items-center gap-1 tabular-nums">
      <Bookmark className="size-3.5" aria-hidden />
      {formatCount(map.saves)}
      <span className="sr-only">{map.saves === 1 ? "save" : "saves"}</span>
    </span>
  ) : null;
  return (
    <article className={cn("relative min-w-0", className)}>
      <MapCover map={map} priority={priority} />
      <h3 className="mt-2.5 line-clamp-2 text-sm leading-snug font-medium break-words text-ink">
        <Link href={mapPath(map.slug) as Route} className={wholeCard}>
          {map.title}
        </Link>
      </h3>
      <p className="mt-0.5 line-clamp-2 text-[0.8125rem] break-words text-ink-muted">
        {mapFacts(map)}
      </p>
      {showAuthor || saves ? (
        <CardAuthor author={showAuthor ? map.author : null}>{saves}</CardAuthor>
      ) : null}
    </article>
  );
}

export function MapsSkeleton({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <CardGridSkeleton layout="tiles" count={count} label="Loading maps" className={className} />
  );
}
