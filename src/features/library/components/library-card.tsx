"use client";

import { AlertCircle, Ellipsis, Globe, Heart, Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { iconButtonClasses } from "@/components/ui/button";
import { CardPicture } from "@/components/ui/card-picture";
import { DropdownMenu } from "@/components/ui/menu";
import { Rating } from "@/components/ui/rating";
import { atLeast, naturalRatio, pictureHeight, tall, textHeight } from "@/components/ui/wall";
import { wholeCard } from "@/components/ui/whole-card";
import { itemInsights } from "@/features/library/details";
import { itemFacts } from "@/features/library/item-facts";
import { itemHref } from "@/features/library/item-href";
import { itemTypeMeta, statusLabel } from "@/features/library/item-types";
import { isMediaType } from "@/features/library/tracker-schema";
import {
  itemImage,
  quoteAttribution,
  quoteSourceTitle,
  thumbnailSize,
  titleRepeatsText,
  type LibraryItem,
} from "@/features/library/types";
import type { Wall } from "@/features/library/wall";
import { progressLabel } from "@/features/media/progress";
import { cn } from "@/lib/utils";
import { cardMark, CardMark } from "./card-mark";
import { itemMenuEntries, type ItemMenuHandlers } from "./item-menu";

/** Shown on hover where there's a mouse, and always where there isn't. */
const onHover =
  "transition-opacity duration-150 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover/card:opacity-100";

/**
 * Opens a save: a real link to its page, or, while it's in Trash, a look at
 * what it was.
 */
export function OpenItem({
  item,
  onOpen,
  className,
  children,
}: {
  item: LibraryItem;
  onOpen: (item: LibraryItem) => void;
  className?: string;
  children: ReactNode;
}) {
  if (!item.deletedAt && !item.pending) {
    return (
      <Link href={itemHref(item.type, item.id)} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      disabled={item.pending}
      onClick={() => onOpen(item)}
      className={cn("text-left", className)}
    >
      {children}
    </button>
  );
}

export function ItemMenu({
  item,
  handlers,
  className,
}: {
  item: LibraryItem;
  handlers: ItemMenuHandlers;
  className?: string;
}) {
  if (item.pending) return null;
  return (
    <DropdownMenu
      label={`Actions for ${item.title}`}
      items={itemMenuEntries(item, handlers)}
      className="relative z-10 shrink-0 has-[[aria-expanded=true]]:z-30"
      renderTrigger={(props) => (
        <button
          {...props}
          type="button"
          aria-label={`More actions for ${item.title}`}
          className={cn(iconButtonClasses({ size: "sm" }), "text-ink-muted", className)}
        >
          <Ellipsis aria-hidden />
        </button>
      )}
    />
  );
}

/**
 * How far someone is with it and what they thought of it: "★ 8/10 · Finished".
 * Nothing for a save that's only waiting its turn.
 */
export function TrackerNote({ item, className }: { item: LibraryItem; className?: string }) {
  const status = item.status === "saved" ? null : statusLabel(item.type, item.status);
  const progress = item.status === "in_progress" ? progressLabel(item) : null;
  if (!item.rating && !status) return null;
  return (
    <p className={cn("flex min-w-0 items-center gap-1.5 text-[0.8125rem]", className)}>
      {item.rating ? <Rating value={item.rating} /> : null}
      {item.rating && status ? (
        <span aria-hidden className="text-ink-subtle">
          ·
        </span>
      ) : null}
      {status ? (
        <span
          className={cn("truncate", item.status === "completed" ? "text-sage" : "text-ink-muted")}
        >
          {progress ?? status}
        </span>
      ) : null}
    </p>
  );
}

/**
 * A quiet mark while details are being read, when that failed, once it's
 * shared, and for what others don't see in a public collection.
 */
export function ItemMarks({ item, onlyYou = false }: { item: LibraryItem; onlyYou?: boolean }) {
  const { status } = item.enrichment;
  const reading = !item.pending && (status === "pending" || status === "processing");
  const own = item.type === "note" || item.type === "quote";
  return (
    <>
      {reading && !own ? (
        <span title="Reading details…" className="shrink-0 text-ink-subtle">
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
          <span className="sr-only">Reading details</span>
        </span>
      ) : null}
      {status === "failed" && !own ? (
        <span title="Couldn't read its details" className="shrink-0 text-ink-subtle">
          <AlertCircle className="size-3.5" aria-hidden />
          <span className="sr-only">Couldn&apos;t read its details</span>
        </span>
      ) : null}
      {item.publication?.status === "published" ? (
        <span title="Shared with Community" className="shrink-0 text-ink-subtle">
          <Globe className="size-3.5" aria-hidden />
          <span className="sr-only">Shared with Community</span>
        </span>
      ) : null}
      {onlyYou && !item.pending ? (
        <span title="Only you see this here" className="shrink-0 text-ink-subtle">
          <Lock className="size-3.5" aria-hidden />
          <span className="sr-only">Only you see this here</span>
        </span>
      ) : null}
    </>
  );
}

const SHAPES = { masonry: "natural", covers: "cover", wide: "wide", grid: "frame" } as const;

/** What stands under a title: one line, and the space above it. */
const LINE = 21.5;
const hasTrackerNote = (item: LibraryItem) => item.rating !== null || item.status !== "saved";

interface LibraryCardProps {
  item: LibraryItem;
  handlers: ItemMenuHandlers;
  wall: Wall;
  priority?: boolean;
  /** Others don't see it in the collection it's shown in. */
  onlyYou?: boolean;
}

/**
 * One save on the wall. Photos fill their card; films, shows, books and games
 * keep their whole cover; notes, quotes and saves without a picture are set
 * in type.
 */
export function LibraryCard(props: LibraryCardProps) {
  const { item, wall } = props;
  const image = itemImage(item);
  // A picture elsewhere may be gone by now.
  const [broken, setBroken] = useState<string | null>(null);
  const picture = image && image !== broken ? image : null;
  if (item.type === "quote" || item.type === "note" || (!picture && wall !== "covers")) {
    return <PaperCard {...props} />;
  }
  return <PictureCard {...props} image={picture} onBroken={() => setBroken(image)} />;
}

function PictureCard({
  item,
  handlers,
  wall,
  priority,
  onlyYou,
  image,
  onBroken,
}: LibraryCardProps & { image: string | null; onBroken: () => void }) {
  const facts = itemFacts(item);
  const size = thumbnailSize(item);
  const cover = isMediaType(item.type);

  return (
    <article
      aria-busy={item.pending || undefined}
      className={cn("group/card relative min-w-0", item.pending && "opacity-60")}
      style={
        wall === "masonry"
          ? tall(
              pictureHeight(naturalRatio(size, cover)),
              12,
              textHeight(item.title, { size: 14, line: 19.25, most: 2, beside: 36, run: 1.06 }),
              hasTrackerNote(item) ? 2 * LINE : LINE,
            )
          : undefined
      }
    >
      <CardPicture
        src={image}
        title={item.title}
        size={size}
        cover={cover}
        shape={SHAPES[wall]}
        sizes={
          wall === "wide" ? "(min-width: 1024px) 22vw, (min-width: 640px) 32vw, 48vw" : undefined
        }
        tall={item.type !== "game"}
        priority={priority}
        onBroken={onBroken}
      >
        <FavoriteButton item={item} onToggle={handlers.toggleFavorite} />
      </CardPicture>

      <div className="flex items-start gap-1 px-0.5 pt-3">
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-sm leading-snug font-bold text-ink">
            <OpenItem item={item} onOpen={handlers.open} className={wholeCard}>
              {item.title}
            </OpenItem>
          </h3>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-ink-muted">
            <span className="truncate">
              {item.pending ? "Saving…" : facts.join(" · ") || itemTypeMeta[item.type].label}
            </span>
            <ItemMarks item={item} onlyYou={onlyYou} />
          </p>
          <TrackerNote item={item} className="mt-0.5" />
        </div>
        <div className="flex shrink-0 flex-col items-center">
          <CardMark {...cardMark(item)} />
          <ItemMenu item={item} handlers={handlers} className="-mr-1 -mb-1.5" />
        </div>
      </div>
    </article>
  );
}

function FavoriteButton({
  item,
  onToggle,
}: {
  item: LibraryItem;
  onToggle: (item: LibraryItem) => void;
}) {
  if (item.pending || item.deletedAt) return null;
  return (
    <button
      type="button"
      aria-label={item.favorite ? `Remove ${item.title} from favorites` : `Favorite ${item.title}`}
      aria-pressed={item.favorite}
      onClick={() => onToggle(item)}
      className={cn(
        iconButtonClasses({ variant: "overlay", size: "sm" }),
        onHover,
        "absolute top-2 right-2 z-10 rounded-full",
        // On a phone it's in the menu, unless there is a favorite to show.
        item.favorite ? "pointer-fine:opacity-100" : "pointer-coarse:hidden",
      )}
    >
      <Heart className={cn(item.favorite && "fill-accent text-accent")} aria-hidden />
    </button>
  );
}

/** Words inside a card's edge, which is 34 pixels in all. */
const QUOTE = { size: 22, line: 26.84, most: 8, beside: 34 + 22, run: 0.735 };
const NOTE = { size: 14, line: 22.75, most: 9, beside: 34 + 14, run: 1.04 };
const NAME = { size: 15, line: 20.63, most: 4, beside: 34 + 14, run: 1.06 };
const TEXT = { size: 13, line: 21.13, most: 5, beside: 34 + 14, run: 1.04 };

/** Notes, quotes, and anything without a picture. */
function PaperCard({ item, handlers, wall, onlyYou }: LibraryCardProps) {
  const meta = itemTypeMeta[item.type];
  const Icon = meta.icon;
  const quote = item.type === "quote";
  const note = item.type === "note";
  const text = item.description?.trim() || (note ? null : itemInsights(item).summary);
  const said = [quoteAttribution(item), quoteSourceTitle(item)].filter(Boolean).join(", ");
  const facts = quote ? said : itemFacts(item).join(" · ");
  const words = quote ? `“${text ?? item.title}”` : text;
  const wordsOnly = quote || (note && titleRepeatsText(item));

  return (
    <article
      aria-busy={item.pending || undefined}
      className={cn(
        "group/card relative flex min-w-0 flex-col rounded-card border border-line bg-surface p-4 transition-colors duration-150 hover:border-line-strong",
        // On a wall it's as tall as it said, down to the gap below it.
        wall === "masonry" ? "mb-5 self-stretch overflow-hidden" : "h-full min-h-44",
        item.pending && "opacity-60",
      )}
      style={
        wall === "masonry"
          ? tall(
              atLeast(
                128,
                // Its edge, and the line with what it is.
                60,
                ...(wordsOnly
                  ? [quote ? 6 : 4, textHeight(words ?? "", quote ? QUOTE : NOTE)]
                  : [text ? 4 : 24, textHeight(item.title, NAME)]),
                ...(!wordsOnly && text ? [6, textHeight(text, TEXT)] : []),
                ...(facts ? [text ? 16 : 2, LINE - 2] : []),
                ...(hasTrackerNote(item) ? [facts || !text ? LINE : 16 + LINE] : []),
              ),
            )
          : undefined
      }
    >
      <div className="-mt-1.5 -mr-2 flex h-8 items-center gap-1.5 text-xs text-ink-subtle">
        <Icon className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{item.pending ? "Saving…" : meta.label}</span>
        {item.favorite ? (
          <Heart className="size-3.5 shrink-0 fill-accent text-accent" aria-label="Favorite" />
        ) : null}
        <ItemMarks item={item} onlyYou={onlyYou} />
        <span className="flex-1" />
        <ItemMenu item={item} handlers={handlers} />
      </div>

      {quote ? (
        <h3 className="mt-1.5 line-clamp-[8] font-serif text-[1.375rem] leading-[1.22] font-normal tracking-normal text-pretty text-ink">
          <OpenItem item={item} onOpen={handlers.open} className={wholeCard}>
            {words}
          </OpenItem>
        </h3>
      ) : wordsOnly ? (
        <h3 className="mt-1 line-clamp-[9] text-sm leading-relaxed font-normal tracking-normal whitespace-pre-line text-ink">
          <OpenItem item={item} onOpen={handlers.open} className={wholeCard}>
            {text}
          </OpenItem>
        </h3>
      ) : (
        <>
          {/* With nothing more to read, the name stands at the foot of the card. */}
          <h3
            className={cn(
              "text-[0.9375rem] leading-snug text-ink",
              // As tall as the pictures beside it, and no taller.
              text && wall === "wide" ? "line-clamp-2" : "line-clamp-4",
              text ? "mt-1" : "mt-auto pt-6",
            )}
          >
            <OpenItem item={item} onOpen={handlers.open} className={wholeCard}>
              {item.title}
            </OpenItem>
          </h3>
          {text ? (
            <p
              className={cn(
                "mt-1.5 text-[0.8125rem] leading-relaxed whitespace-pre-line text-ink-muted",
                wall === "wide" ? "line-clamp-4" : "line-clamp-5",
              )}
            >
              {text}
            </p>
          ) : null}
        </>
      )}

      {facts || hasTrackerNote(item) ? (
        <div className={cn("text-[0.8125rem] text-ink-muted", text ? "mt-auto pt-4" : "mt-0.5")}>
          {facts ? <p className="truncate">{facts}</p> : null}
          <TrackerNote item={item} className="mt-0.5" />
        </div>
      ) : null}
    </article>
  );
}
