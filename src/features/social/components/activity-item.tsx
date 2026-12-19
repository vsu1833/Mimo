import Image from "next/image";
import { Avatar } from "@/components/ui/avatar";
import { RatingPill } from "@/components/ui/rating";
import { describeItem, itemRating, kindLabel } from "@/features/content/content-meta";
import type { ContentItem, MediaImage } from "@/features/content/types";
import type { Activity, Collection, UserProfile } from "@/features/social/types";
import { formatDate } from "@/lib/format";
import { CollectionCard } from "./collection-card";

const verbs: Record<Activity["action"], string> = {
  saved: "saved",
  recommended: "recommends",
  "added-to-collection": "added to",
  "created-collection": "started a collection",
};

/** One entry in the following feed. */
export function ActivityItem({
  activity,
  actor,
  item,
  collection,
  collectionImages = [],
}: {
  activity: Activity;
  actor: UserProfile;
  item?: ContentItem;
  collection?: Collection;
  collectionImages?: MediaImage[];
}) {
  return (
    <article className="flex gap-3 sm:gap-4">
      <Avatar name={actor.name} image={actor.avatar} size="md" className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-relaxed text-ink-muted">
          <span className="font-medium text-ink">{actor.name}</span> {verbs[activity.action]}
          {activity.action === "added-to-collection" && collection ? (
            <span className="font-medium text-ink"> {collection.title}</span>
          ) : null}
          <span aria-hidden className="text-ink-subtle">
            {" "}
            ·{" "}
          </span>
          <time dateTime={activity.at} className="text-ink-subtle">
            {formatDate(activity.at)}
          </time>
        </p>

        {activity.comment ? (
          <p className="mt-2 border-l-2 border-accent/50 pl-3 font-display text-lg leading-snug text-ink">
            {activity.comment}
          </p>
        ) : null}

        {item ? <FeedItemPreview item={item} /> : null}

        {!item && collection ? (
          <CollectionCard
            collection={collection}
            images={collectionImages}
            className="mt-3 max-w-sm"
          />
        ) : null}
      </div>
    </article>
  );
}

/** Horizontal preview of a saved item inside a feed entry. */
function FeedItemPreview({ item }: { item: ContentItem }) {
  const rating = itemRating(item);
  const poster = item.kind === "film" || item.kind === "book";

  return (
    <div className="group/card mt-3 flex overflow-hidden rounded-card border border-line bg-surface shadow-1 transition-shadow duration-300 hover:shadow-2">
      {item.image ? (
        <div
          className={poster ? "relative w-24 shrink-0 sm:w-28" : "relative w-32 shrink-0 sm:w-48"}
        >
          <Image
            src={item.image.src}
            alt={item.image.alt}
            fill
            sizes="200px"
            className="object-cover transition-transform duration-700 ease-out-soft group-hover/card:scale-[1.04]"
          />
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 p-4 sm:p-5">
        <p className="text-[0.6875rem] font-medium tracking-wider text-ink-subtle uppercase">
          {kindLabel(item)}
        </p>
        <h3 className="font-display text-xl leading-tight text-ink sm:text-[1.375rem]">
          {item.title}
        </h3>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[0.8125rem] text-ink-muted">
          {describeItem(item).join(" · ")}
          {rating ? <RatingPill value={rating} /> : null}
        </p>
      </div>
    </div>
  );
}
