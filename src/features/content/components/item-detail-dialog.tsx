"use client";

import { Archive, FolderPlus, Heart, MapPin, Share, Sparkles } from "lucide-react";
import Image from "next/image";
import { usePreviewNotice } from "@/components/feedback/use-preview-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { RatingPill } from "@/components/ui/rating";
import {
  describeItem,
  itemCategoryBadge,
  itemRating,
  itemSourceName,
  kindLabel,
} from "@/features/content/content-meta";
import type { ContentItem } from "@/features/content/types";
import { formatDate } from "@/lib/format";

/**
 * Lightweight preview modal opened when clicking any card in the masonry grid.
 * Keeps the masonry wall clean while exposing full details, notes, and actions.
 */
export function ItemDetailDialog({
  item,
  onClose,
}: {
  item: ContentItem | null;
  onClose: () => void;
}) {
  const notify = usePreviewNotice();

  if (!item) return null;

  const category = itemCategoryBadge(item);
  const rating = itemRating(item);
  const source = itemSourceName(item);
  const details = describeItem(item);

  return (
    <Dialog
      open={Boolean(item)}
      onClose={onClose}
      title={item.title}
      size="lg"
      description={
        <span className="inline-flex flex-wrap items-center gap-2">
          <Badge tone="outline">{category?.label ?? kindLabel(item)}</Badge>
          <span>{source}</span>
          <span aria-hidden>·</span>
          <span>Saved {formatDate(item.savedAt)}</span>
          {rating ? <RatingPill value={rating} /> : null}
        </span>
      }
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={() => notify("Archiving")}>
            <Archive className="size-4" aria-hidden />
            Archive
          </Button>
          <Button variant="secondary" size="sm" onClick={() => notify("Collections")}>
            <FolderPlus className="size-4" aria-hidden />
            Add to collection
          </Button>
          <Button variant="secondary" size="sm" onClick={() => notify("Sharing")}>
            <Share className="size-4" aria-hidden />
            Share
          </Button>
          <Button variant="primary" size="sm" onClick={() => notify("Favoriting")}>
            <Heart className="size-4" aria-hidden />
            {item.favorite ? "Favorited" : "Favorite"}
          </Button>
        </>
      }
    >
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-start">
        {item.image ? (
          <div
            className="relative w-full overflow-hidden rounded-card bg-surface-muted ring-1 ring-line"
            style={{ aspectRatio: `${item.image.width} / ${item.image.height}` }}
          >
            <Image
              src={item.image.src}
              alt={item.image.alt}
              fill
              sizes="(min-width: 768px) 320px, 90vw"
              className="object-cover"
            />
          </div>
        ) : null}

        <div className={item.image ? "grid gap-4" : "grid gap-4 sm:col-span-2"}>
          {item.kind === "quote" ? (
            <blockquote className="rounded-card border border-line bg-surface-muted/50 p-5 font-display text-2xl leading-snug text-ink">
              “{item.text}”
              <footer className="mt-3 font-sans text-sm text-ink-muted">
                — {item.attribution}
                {item.sourceTitle ? <span className="italic">, {item.sourceTitle}</span> : null}
              </footer>
            </blockquote>
          ) : null}

          {item.kind === "note" ? (
            <p className="rounded-card border border-line bg-surface-muted/50 p-4 text-sm leading-relaxed whitespace-pre-wrap text-ink">
              {item.body}
            </p>
          ) : null}

          {item.kind === "article" ? (
            <p className="text-sm leading-relaxed text-ink-muted">{item.excerpt}</p>
          ) : null}

          {item.kind === "post" ? (
            <div className="rounded-card border border-line bg-surface-muted/40 p-4">
              <p className="text-xs font-medium text-ink">
                {item.author.name}{" "}
                <span className="font-normal text-ink-muted">@{item.author.handle}</span>
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{item.text}</p>
            </div>
          ) : null}

          {item.kind === "place" ? (
            <div className="flex items-center gap-2 text-sm text-ink-muted">
              <MapPin className="size-4 text-accent" aria-hidden />
              <span>
                {item.neighborhood}, {item.city} ·{" "}
                {item.status === "visited" ? "Visited" : "Want to go"}
              </span>
            </div>
          ) : null}

          {details.length ? (
            <div className="flex flex-wrap gap-1.5">
              {details.map((part) => (
                <Badge key={part} tone="neutral">
                  {part}
                </Badge>
              ))}
            </div>
          ) : null}

          {item.note ? (
            <div className="rounded-control border border-line bg-surface p-3.5">
              <p className="text-[0.6875rem] font-medium tracking-wider text-ink-subtle uppercase">
                Personal note
              </p>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">{item.note}</p>
            </div>
          ) : null}

          <p className="flex items-center gap-1.5 text-xs text-ink-subtle">
            <Sparkles className="size-3.5 text-accent" aria-hidden />
            Sample preview item. Real link previews arrive with accounts.
          </p>
        </div>
      </div>
    </Dialog>
  );
}
