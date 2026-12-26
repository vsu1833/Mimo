import { ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { panelCard, PanelGroup } from "@/components/layout/panel";
import { Avatar } from "@/components/ui/avatar";
import { Day } from "@/components/ui/day";
import { Rating } from "@/components/ui/rating";
import { wholeCard } from "@/components/ui/whole-card";
import { EXPLORE_PATH } from "@/features/auth/routes";
import { attempt } from "@/features/discovery/attempt";
import { exploreHref } from "@/features/discovery/filters";
import { itemDetails } from "@/features/library/details";
import type { LibraryItem } from "@/features/library/types";
import { whatTheyDid } from "@/features/publishing/public-details";
import { recommendationPath, type PublicRecommendation } from "@/features/publishing/types";
import { cn } from "@/lib/utils";
import type { Subject } from "../data";
import { readPostsAbout } from "../reads";

/** One of them, in a few lines. All of it leads to the post. */
function Say({ post }: { post: PublicRecommendation }) {
  const { author, rating, caption, publishedAt } = post;
  return (
    <article
      className={cn(
        panelCard,
        "relative flex gap-3 transition-colors duration-150 hover:border-line-strong",
      )}
    >
      <Avatar name={author.displayName} src={author.avatarUrl} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-bold text-ink">
              <Link
                href={recommendationPath(post.id)}
                className={cn(wholeCard, "after:rounded-3xl")}
              >
                {author.displayName}
              </Link>
            </h3>
            <p className="truncate text-xs text-ink-subtle">
              {whatTheyDid(post.type, post.experience)}
              {publishedAt ? (
                <>
                  {" "}
                  · <Day at={publishedAt} />
                </>
              ) : null}
            </p>
          </div>
          {rating ? <Rating value={rating} className="text-sm font-medium" /> : null}
        </div>
        {caption ? (
          <p className="mt-1.5 line-clamp-4 text-sm leading-relaxed break-words whitespace-pre-line text-ink-muted">
            {caption}
          </p>
        ) : null}
      </div>
    </article>
  );
}

/**
 * What other people say about the same film, book, place or whatever it is.
 * Only there when somebody does.
 */
export async function OthersSay({
  subject,
  except = null,
}: {
  subject: Subject;
  /** The post that's being looked at already. */
  except?: string | null;
}) {
  const { type, title, url } = subject;
  // Only what tells two things with one title apart.
  const { year, author, city } = subject.details;
  const details = { ...(year && { year }), ...(author && { author }), ...(city && { city }) };
  const read = await attempt("what others say", () =>
    readPostsAbout({ type, title, url, details }, { except, limit: 4 }),
  );
  if (!read?.posts.length) return null;
  const { posts, more } = read;
  const all = exploreHref(EXPLORE_PATH, {
    view: "recommendations",
    query: title,
    types: [type],
  }) as Route;
  return (
    <PanelGroup
      id="others-say"
      label="What others say"
      aside={
        more ? (
          <Link
            href={all}
            className="inline-flex items-center gap-0.5 rounded-control px-2 text-[0.8125rem] text-ink-muted transition-colors hover:text-ink"
          >
            See all
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        ) : null
      }
    >
      <ul className="grid gap-2">
        {posts.map((post) => (
          <li key={post.id} className="min-w-0">
            <Say post={post} />
          </li>
        ))}
      </ul>
    </PanelGroup>
  );
}

/** The same for something in the reader's own library. Nobody learns that it's there. */
export function OthersSayAbout({ item }: { item: LibraryItem }) {
  const { type, title, originalUrl: url } = item;
  return <OthersSay subject={{ type, title, details: itemDetails(item), url }} />;
}
