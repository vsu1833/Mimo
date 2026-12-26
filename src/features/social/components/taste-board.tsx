import Link from "next/link";
import type { CSSProperties } from "react";
import { CardPicture } from "@/components/ui/card-picture";
import { Rating } from "@/components/ui/rating";
import { itemTypeMeta } from "@/features/library/item-types";
import { quoteSource, recommendationLine } from "@/features/publishing/public-details";
import { recommendationPath, type PublicRecommendation } from "@/features/publishing/types";
import { cn } from "@/lib/utils";
import { tasteRatio } from "../taste-layout";

/** As wide as it should be for the height of its row. */
const shape = "aspect-[min(var(--shape),var(--widest))]";

/**
 * What someone chose to be known by, hung like pictures on a wall: every row
 * has one height, and everything in it keeps its own shape. Names go under
 * the pictures, never over them.
 */
export function TasteBoard({
  items,
  className,
}: {
  items: PublicRecommendation[];
  className?: string;
}) {
  return (
    <div className={cn("@container", className)}>
      <ul
        aria-label="Taste Board"
        className="flex flex-wrap gap-x-3 gap-y-5 [--row:10.5rem] [--widest:1.333] after:grow-[999] after:content-[''] @2xl:gap-x-4 @2xl:gap-y-7 @2xl:[--row:13rem] @2xl:[--widest:1.8] @5xl:gap-x-5 @5xl:[--row:15.5rem]"
      >
        {items.map((rec, index) => (
          <li
            key={rec.id}
            style={{ "--shape": tasteRatio(rec).toFixed(3) } as CSSProperties}
            className="min-w-0 grow-[min(var(--shape),var(--widest))] basis-[calc(min(var(--shape),var(--widest))*var(--row))]"
          >
            <Tile rec={rec} priority={index < 4} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tile({ rec, priority }: { rec: PublicRecommendation; priority: boolean }) {
  const quote = rec.type === "quote";
  const meta = itemTypeMeta[rec.type];
  const Icon = meta.icon;
  const picture = quote ? null : rec.cover;
  const line = quote
    ? (quoteSource(rec.details) ?? meta.label)
    : recommendationLine(rec.type, rec.details).join(" · ");

  return (
    <Link
      href={recommendationPath(rec.id)}
      className="group/tile block rounded-card focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
    >
      {picture ? (
        <CardPicture
          src={picture.src}
          title={rec.title}
          shape="natural"
          sizes="(min-width: 1024px) 28rem, 60vw"
          priority={priority}
          className={shape}
        />
      ) : (
        <span
          className={cn(
            "flex flex-col overflow-hidden rounded-card border border-line bg-surface p-4 transition-colors duration-150 group-hover/tile:border-line-strong @2xl:p-5",
            shape,
          )}
        >
          <span className="flex items-center gap-1.5 text-xs text-ink-subtle">
            <Icon className="size-3.5 shrink-0" aria-hidden />
            {meta.label}
          </span>
          {quote ? (
            <span className="mt-3 line-clamp-5 font-serif text-xl leading-[1.2] text-pretty break-words text-ink @2xl:text-2xl @2xl:leading-[1.2]">
              “{rec.description ?? rec.title}”
            </span>
          ) : (
            <span className="mt-3 line-clamp-5 text-[0.9375rem] leading-snug font-medium break-words text-ink">
              {rec.title}
            </span>
          )}
        </span>
      )}
      <span className="mt-2.5 block">
        {picture ? (
          <span className="block truncate text-sm leading-snug font-medium text-ink underline-offset-4 group-hover/tile:underline">
            {rec.title}
          </span>
        ) : null}
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-ink-muted">
          {rec.rating ? <Rating value={rec.rating} /> : null}
          <span className="truncate">{line}</span>
        </span>
      </span>
    </Link>
  );
}
