"use client";

import { Heart } from "lucide-react";
import { Day } from "@/components/ui/day";
import { Photo } from "@/components/ui/photo";
import { itemFacts } from "@/features/library/item-facts";
import { itemTypeMeta } from "@/features/library/item-types";
import { isMediaType } from "@/features/library/tracker-schema";
import { itemImage, type LibraryItem } from "@/features/library/types";
import { cn } from "@/lib/utils";
import type { ItemMenuHandlers } from "./item-menu";
import { ItemMarks, ItemMenu, OpenItem, TrackerNote } from "./library-card";

/** One save as a line in a list. */
export function LibraryRow({
  item,
  handlers,
  onlyYou,
}: {
  item: LibraryItem;
  handlers: ItemMenuHandlers;
  onlyYou?: boolean;
}) {
  const meta = itemTypeMeta[item.type];
  const Icon = meta.icon;
  const title = item.type === "quote" ? `“${item.description ?? item.title}”` : item.title;

  return (
    <article
      aria-busy={item.pending || undefined}
      className={cn(
        "group/card relative flex min-w-0 items-center gap-3 py-2 sm:gap-4",
        item.pending && "opacity-60",
      )}
    >
      <span className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-control bg-surface-muted text-ink-subtle">
        <Photo
          src={itemImage(item)}
          fill
          sizes="3rem"
          className={isMediaType(item.type) ? "object-contain p-1" : "object-cover"}
          instead={<Icon className="size-4.5" strokeWidth={1.75} aria-hidden />}
        />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-ink">
          <OpenItem
            item={item}
            onOpen={handlers.open}
            className="min-w-0 truncate outline-none after:absolute after:-inset-x-2 after:inset-y-0 after:rounded-control hover:after:bg-ink/[0.03] focus-visible:after:outline-2 focus-visible:after:outline-ink"
          >
            {title}
          </OpenItem>
          {item.favorite ? (
            <Heart className="size-3.5 shrink-0 fill-accent text-accent" aria-label="Favorite" />
          ) : null}
        </h3>
        <p className="flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-ink-muted">
          <span className="truncate">
            {item.pending ? "Saving…" : [meta.label, ...itemFacts(item)].join(" · ")}
          </span>
          <ItemMarks item={item} onlyYou={onlyYou} />
        </p>
      </div>
      <TrackerNote item={item} className="hidden w-32 shrink-0 md:flex" />
      <time
        dateTime={item.createdAt}
        className="hidden w-14 shrink-0 text-right text-[0.8125rem] text-ink-muted tabular-nums sm:block"
      >
        <Day at={item.createdAt} short />
      </time>
      <ItemMenu item={item} handlers={handlers} />
    </article>
  );
}
