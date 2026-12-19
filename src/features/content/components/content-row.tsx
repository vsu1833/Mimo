import Image from "next/image";
import { RatingPill } from "@/components/ui/rating";
import { describeItem, itemRating, kindLabel, kindMeta } from "@/features/content/content-meta";
import type { ContentItem } from "@/features/content/types";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CardActions } from "./card-actions";
import { MetaRow } from "./card-parts";

/** Compact list-layout row shared by every content type. */
export function ContentRow({ item, className }: { item: ContentItem; className?: string }) {
  const Icon = kindMeta[item.kind].icon;
  const rating = itemRating(item);
  const tall = item.kind === "book" || item.kind === "film";

  return (
    <article
      className={cn(
        "group/card flex min-w-0 items-center gap-4 rounded-card p-2.5 transition-colors hover:bg-surface sm:gap-5 sm:p-3",
        className,
      )}
    >
      <div
        className={cn(
          "relative shrink-0 overflow-hidden bg-surface-muted",
          tall ? "h-[4.5rem] w-12 rounded-md" : "size-[4.5rem] rounded-[0.875rem]",
          (item.kind === "quote" || item.kind === "note") &&
            "flex items-center justify-center bg-accent-soft text-accent",
        )}
      >
        {item.image ? (
          <Image src={item.image.src} alt="" fill sizes="80px" className="object-cover" />
        ) : (
          <Icon className="size-6" aria-hidden />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="mb-0.5 flex items-center gap-1.5 text-[0.6875rem] font-medium tracking-wider text-ink-subtle uppercase">
          <Icon className="size-3" aria-hidden />
          {kindLabel(item)}
        </p>
        <h3 className="truncate font-medium text-ink">
          {item.kind === "quote" ? `“${item.text}”` : item.title}
        </h3>
        <MetaRow
          className="mt-0.5"
          parts={[...describeItem(item), rating ? <RatingPill key="r" value={rating} /> : null]}
        />
      </div>
      <time
        dateTime={item.savedAt}
        className="hidden shrink-0 text-xs text-ink-subtle tabular-nums sm:block"
      >
        {formatDate(item.savedAt)}
      </time>
      <CardActions title={item.title} favorite={item.favorite} tone="plain" className="shrink-0" />
    </article>
  );
}
