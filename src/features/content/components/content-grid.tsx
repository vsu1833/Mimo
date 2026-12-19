"use client";

import { useState, type ReactNode } from "react";
import type { CardLayout, ContentItem } from "@/features/content/types";
import { cn } from "@/lib/utils";
import { ContentCard } from "./content-card";
import { ContentRow } from "./content-row";
import { ItemDetailDialog } from "./item-detail-dialog";

/**
 * Lays out content items as a Pinterest-style masonry wall, an even grid, or
 * a list. Masonry uses CSS columns for fluid zero-shift responsiveness across
 * mobile (2 cols), tablet (3 cols), laptop (4 cols) and desktop (5 cols), and
 * gracefully switches to a horizontal grid row when few filtered cards match.
 */
export function ContentGrid({
  items,
  layout = "masonry",
  columns = "default",
  priorityCount = 0,
  hideActions,
  leadingSlot,
  onRemoveLocal,
  className,
}: {
  items: ContentItem[];
  layout?: CardLayout;
  /** "wide" / "default" scale up to 5 columns on 1440px+ desktop; "narrow" caps at 3. */
  columns?: "default" | "wide" | "narrow";
  /** Number of leading images to load eagerly (above the fold). */
  priorityCount?: number;
  hideActions?: boolean;
  /** Optional leading card pinned at top-left (e.g. Quick Note Card on Home). */
  leadingSlot?: ReactNode;
  onRemoveLocal?: (id: string) => void;
  className?: string;
}) {
  const [selectedItem, setSelectedItem] = useState<ContentItem | null>(null);

  if (layout === "list") {
    return (
      <div className={cn("-mx-2.5 grid gap-1 sm:-mx-3", className)}>
        {leadingSlot ? <div className="mb-3 px-2.5 sm:px-3">{leadingSlot}</div> : null}
        {items.map((item) => (
          <ContentRow key={item.id} item={item} />
        ))}
      </div>
    );
  }

  const totalCount = items.length + (leadingSlot ? 1 : 0);
  const useSparseGrid = layout === "masonry" && totalCount > 0 && totalCount <= 4;

  const columnClasses = {
    narrow:
      layout === "grid" || useSparseGrid ? "grid-cols-2 lg:grid-cols-3" : "columns-2 lg:columns-3",
    default:
      layout === "grid" || useSparseGrid
        ? "grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
        : "columns-2 md:columns-3 lg:columns-4 xl:columns-5",
    wide:
      layout === "grid" || useSparseGrid
        ? "grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
        : "columns-2 md:columns-3 lg:columns-4 xl:columns-5",
  }[columns];

  return (
    <>
      <div
        className={cn(
          layout === "grid" || useSparseGrid
            ? "grid items-start gap-x-3.5 gap-y-6 sm:gap-x-4 sm:gap-y-7 lg:gap-x-5"
            : "gap-3.5 sm:gap-4 lg:gap-5 [&>*]:mb-5 [&>*]:break-inside-avoid sm:[&>*]:mb-6",
          columnClasses,
          className,
        )}
      >
        {leadingSlot}
        {items.map((item, index) => (
          <ContentCard
            key={item.id}
            item={item}
            variant={layout === "grid" ? "grid" : "masonry"}
            priority={index < priorityCount}
            hideActions={hideActions}
            onOpenDetail={setSelectedItem}
            onRemoveLocal={onRemoveLocal}
          />
        ))}
      </div>
      <ItemDetailDialog item={selectedItem} onClose={() => setSelectedItem(null)} />
    </>
  );
}
