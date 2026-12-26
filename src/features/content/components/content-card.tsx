"use client";

import { Play, Quote as QuoteIcon, StickyNote } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { itemCategoryBadge, itemSourceName } from "@/features/content/content-meta";
import type { ContentItem, NoteItem, QuoteItem } from "@/features/content/types";
import { formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CardActions, CardFavoriteButton } from "./card-actions";
import { CardMedia, SourceIndicator } from "./card-parts";

export type CardVariant = "masonry" | "grid";

interface CardProps {
  item: ContentItem;
  /** In "grid" every card uses the same media ratio so rows line up. */
  variant?: CardVariant;
  priority?: boolean;
  /** Hide hover/contextual actions (e.g. on another person's content preview). */
  hideActions?: boolean;
  onOpenDetail?: (item: ContentItem) => void;
}

const GRID_ASPECT = "aspect-[4/5]";

/**
 * Gallery-first content card used across Home, Library, Explore, and Profile.
 * Preserves natural image aspect ratios in masonry mode and keeps metadata
 * restrained: visual thumbnail, title, source indicator, optional category
 * label, and contextual menu.
 */
export function ContentCard({
  item,
  variant = "masonry",
  priority,
  hideActions,
  onOpenDetail,
}: CardProps) {
  if (item.kind === "quote") {
    return (
      <QuoteCard
        item={item}
        variant={variant}
        hideActions={hideActions}
        onOpenDetail={onOpenDetail}
      />
    );
  }

  if (item.kind === "note") {
    return (
      <NoteCard
        item={item}
        variant={variant}
        hideActions={hideActions}
        onOpenDetail={onOpenDetail}
      />
    );
  }

  const category = itemCategoryBadge(item);
  const showCategory = Boolean(
    item.topic || item.kind === "film" || item.kind === "recipe" || item.kind === "book",
  );
  const isVideo = item.kind === "video";
  const isBook = item.kind === "book";
  const sourceLabel = itemSourceName(item);

  return (
    <article
      className={cn(
        "group/card relative flex flex-col has-[[aria-expanded=true]]:z-30",
        onOpenDetail && "cursor-pointer",
      )}
    >
      {item.image ? (
        <div className="relative">
          <button
            type="button"
            onClick={() => onOpenDetail?.(item)}
            aria-label={`Preview ${item.title}`}
            className="block w-full rounded-card text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <CardMedia
              image={item.image}
              aspect={variant === "grid" ? GRID_ASPECT : undefined}
              priority={priority}
            >
              {/* Tactile book spine catchlight */}
              {isBook ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 left-0 w-[6%] bg-gradient-to-r from-black/30 via-white/15 to-transparent"
                />
              ) : null}

              {/* Video hover play affordance + subtle corner duration */}
              {isVideo ? (
                <>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover/card:opacity-100"
                  >
                    <span className="flex size-11 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-md">
                      <Play className="ml-0.5 size-4.5" fill="currentColor" aria-hidden />
                    </span>
                  </span>
                  <Badge
                    tone="overlay"
                    className="pointer-events-none absolute right-2.5 bottom-2.5 h-5 px-2 text-[0.6875rem] tabular-nums"
                  >
                    {formatDuration(item.durationSeconds)}
                  </Badge>
                </>
              ) : null}

              {/* Subtle status dot on Place cards only on hover */}
              {item.kind === "place" ? (
                <span className="pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-0.5 text-[0.6875rem] font-medium text-white opacity-0 backdrop-blur-md transition-opacity duration-200 group-hover/card:opacity-100">
                  <span
                    aria-hidden
                    className={cn(
                      "size-1.5 rounded-full",
                      item.status === "visited" ? "bg-[#a3d9a5]" : "bg-[#f6b38f]",
                    )}
                  />
                  {item.neighborhood}
                </span>
              ) : null}
            </CardMedia>
          </button>

          {hideActions ? null : (
            <CardFavoriteButton
              title={item.title}
              favorite={item.favorite}
              className="absolute top-2.5 right-2.5 z-10"
            />
          )}
        </div>
      ) : null}

      {/* Title, then one quiet line saying what it is */}
      <div className="flex items-start gap-2 pt-2.5">
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-[0.875rem] leading-snug font-medium text-pretty text-ink">
            <button
              type="button"
              onClick={() => onOpenDetail?.(item)}
              className="text-left transition-colors hover:text-ink-muted focus-visible:outline-none"
            >
              {item.title}
            </button>
          </h3>
          <p className="mt-0.5 truncate text-xs text-ink-subtle">
            {showCategory && category ? category.label : sourceLabel}
          </p>
        </div>
        {hideActions ? null : (
          <CardActions
            title={item.title}
            favorite={item.favorite}
            onOpenDetail={onOpenDetail ? () => onOpenDetail(item) : undefined}
            className="-mt-0.5 shrink-0"
          />
        )}
      </div>
    </article>
  );
}

function CardSurfaceHeader({
  label,
  icon,
  item,
  hideActions,
  onOpenDetail,
}: {
  label: string;
  icon: ReactNode;
  item: ContentItem;
  hideActions?: boolean;
  onOpenDetail?: (item: ContentItem) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-subtle">
        {icon}
        {label}
      </span>
      {hideActions ? null : (
        <CardActions
          title={item.title}
          favorite={item.favorite}
          onOpenDetail={onOpenDetail ? () => onOpenDetail(item) : undefined}
        />
      )}
    </div>
  );
}

function QuoteCard({
  item,
  variant,
  hideActions,
  onOpenDetail,
}: {
  item: QuoteItem;
  variant?: CardVariant;
  hideActions?: boolean;
  onOpenDetail?: (item: ContentItem) => void;
}) {
  return (
    <article className="group/card relative flex flex-col has-[[aria-expanded=true]]:z-30">
      <h3 className="sr-only">{item.title}</h3>
      <figure
        className={cn(
          "flex flex-col justify-between rounded-card border border-line bg-surface p-5 shadow-1 transition-colors hover:border-line-strong",
          variant === "grid" && "aspect-[4/5]",
        )}
      >
        <CardSurfaceHeader
          label="Quote"
          icon={
            <QuoteIcon
              className="size-3.5 text-ink-subtle"
              fill="currentColor"
              strokeWidth={0}
              aria-hidden
            />
          }
          item={item}
          hideActions={hideActions}
          onOpenDetail={onOpenDetail}
        />
        <button
          type="button"
          onClick={() => onOpenDetail?.(item)}
          className="mt-3 text-left focus-visible:outline-none"
        >
          <blockquote className="font-display text-[1.45rem] leading-[1.2] text-balance text-ink">
            “{item.text}”
          </blockquote>
        </button>
        <figcaption className="mt-4 flex items-center justify-between gap-2 text-xs text-ink-muted">
          <span className="truncate">
            <span className="font-medium text-ink">{item.attribution}</span>
            {item.sourceTitle ? <span className="italic">, {item.sourceTitle}</span> : null}
          </span>
          <SourceIndicator item={item} />
        </figcaption>
      </figure>
    </article>
  );
}

function NoteCard({
  item,
  variant,
  hideActions,
  onOpenDetail,
}: {
  item: NoteItem;
  variant?: CardVariant;
  hideActions?: boolean;
  onOpenDetail?: (item: ContentItem) => void;
}) {
  return (
    <article className="group/card relative flex flex-col has-[[aria-expanded=true]]:z-30">
      <div
        className={cn(
          "flex flex-col rounded-card border border-line bg-surface p-5 shadow-1 transition-colors hover:border-line-strong",
          variant === "grid" && "aspect-[4/5]",
        )}
      >
        <CardSurfaceHeader
          label="Note"
          icon={<StickyNote className="size-3.5 text-ink-subtle" aria-hidden />}
          item={item}
          hideActions={hideActions}
          onOpenDetail={onOpenDetail}
        />
        <button
          type="button"
          onClick={() => onOpenDetail?.(item)}
          className="mt-3 text-left focus-visible:outline-none"
        >
          <h3 className="line-clamp-2 text-[0.9375rem] font-medium text-ink">{item.title}</h3>
          <p className="mt-1.5 line-clamp-5 text-[0.8125rem] leading-relaxed whitespace-pre-line text-ink-muted">
            {item.body}
          </p>
        </button>
      </div>
    </article>
  );
}
