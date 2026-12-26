import { ArrowUpRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { FoldedText } from "@/components/ui/folded-text";
import { Photo } from "@/components/ui/photo";
import { Rating } from "@/components/ui/rating";
import { Skeleton } from "@/components/ui/skeleton";
import { EngagementBar } from "@/features/engagement/components/engagement-bar";
import { isLibraryType, itemTypeMeta } from "@/features/library/item-types";
import { isMediaType } from "@/features/library/tracker-schema";
import {
  oneOf,
  quoteSource,
  recommendationByline,
  recommendationFacts,
  whatTheyDid,
} from "@/features/publishing/public-details";
import { recommendationPath, type PublicRecommendation } from "@/features/publishing/types";
import { SafetyMenu } from "@/features/safety/components/safety-menu";
import { FollowButton } from "@/features/social/components/follow-button";
import { profilePath } from "@/features/social/people";
import { formatFullDate, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OwnCopy } from "../types";
import { KeepButton } from "./keep-button";

/** Covers and tall photos stand beside the text; wide photos run across the card. */
function standsBeside({ type, cover }: PublicRecommendation) {
  if (!cover) return false;
  return (
    isMediaType(type) || Boolean(cover.width && cover.height && cover.height > cover.width * 1.05)
  );
}

function Picture({
  post,
  href,
  beside,
  priority,
}: {
  post: PublicRecommendation;
  href: Route;
  beside: boolean;
  priority?: boolean;
}) {
  const { cover, type } = post;
  if (!cover) return null;
  const Icon = itemTypeMeta[type].icon;
  const media = isMediaType(type);
  const ratio = cover.width && cover.height ? cover.width / cover.height : media ? 2 / 3 : 4 / 3;
  return (
    <Link
      href={href}
      tabIndex={-1}
      aria-hidden
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-card bg-surface-muted",
        // Not so tall that what it's about ends up below the edge of the screen.
        beside ? "w-24 self-start sm:row-span-2 sm:w-32" : "col-span-2 w-full sm:max-h-84",
      )}
      style={{
        aspectRatio: beside
          ? Math.max(ratio, media ? 0.6 : 0.8)
          : Math.min(Math.max(ratio, 4 / 3), 16 / 9),
      }}
    >
      <Photo
        src={cover.src}
        fill
        sizes={beside ? "8rem" : "(min-width: 768px) 38rem, 100vw"}
        preload={priority}
        className="object-cover"
        instead={<Icon className="size-6 text-ink-subtle" strokeWidth={1.5} aria-hidden />}
      />
      <span className="absolute inset-0 rounded-card ring-1 ring-black/[0.06] ring-inset dark:ring-white/[0.08]" />
    </Link>
  );
}

/**
 * One post: who it's by and what they did, the thing itself, what they give it
 * and what they wrote. Below that, what the reader can do: like it, talk about
 * it, or put the same thing in their own library.
 */
export function PostCard({
  post,
  now,
  liked,
  copy,
  author,
  signedIn = true,
  priority,
}: {
  post: PublicRecommendation;
  /** When it was read (ms), for "2 hr ago". */
  now: number;
  liked: boolean;
  /** What the reader has of the same thing. */
  copy?: OwnCopy;
  /** Its author's id and whether the reader follows them; missing on their own posts. */
  author?: { id: string; following: boolean };
  /** False on pages anyone can open, where every button leads to signing in. */
  signedIn?: boolean;
  priority?: boolean;
}) {
  const { type, title, rating, caption, description, details, publishedAt } = post;
  const href = recommendationPath(post.id);
  const profile = profilePath(post.author.username) as Route;
  const quote = type === "quote";
  const beside = !quote && standsBeside(post);
  const source = quote ? quoteSource(details) : null;
  const facts = [recommendationByline(type, details), ...recommendationFacts(type, details)].filter(
    Boolean,
  );
  // An article or a video is somewhere else, one click away.
  const opens = post.sourceUrl && !isLibraryType(type) ? post.sourceUrl : null;
  const words = caption ?? (quote ? null : description);

  const heading = (
    <div className={cn("min-w-0", !beside && "col-span-2")}>
      <h2 className="text-[1.0625rem] leading-snug break-words text-ink">
        <Link href={href} className="underline-offset-4 hover:underline">
          {title}
        </Link>
      </h2>
      {facts.length || opens ? (
        <p className="mt-0.5 text-sm break-words text-ink-muted">
          {facts.join(" · ")}
          {facts.length && opens ? " · " : null}
          {opens ? (
            <a
              href={opens}
              target="_blank"
              rel="noopener noreferrer nofollow ugc"
              className="inline-flex items-center gap-0.5 underline-offset-4 hover:text-ink hover:underline"
            >
              {post.source ?? "Open the original"}
              <ArrowUpRight className="size-3.5" aria-hidden />
              <span className="sr-only"> (opens the original)</span>
            </a>
          ) : null}
        </p>
      ) : null}
      {rating ? <Rating value={rating} className="mt-2 text-sm font-medium" /> : null}
    </div>
  );

  return (
    <article
      className="rounded-panel border border-line bg-surface p-4 sm:p-5"
      aria-labelledby={`post-${post.id}`}
    >
      <header className="flex items-center gap-2.5">
        <Link href={profile} tabIndex={-1} aria-hidden className="shrink-0">
          <Avatar name={post.author.displayName} src={post.author.avatarUrl} size="md" />
        </Link>
        <div className="min-w-0 flex-1">
          <p id={`post-${post.id}`} className="sr-only">
            {post.author.displayName} {whatTheyDid(type, post.experience, oneOf(type))}: {title}
          </p>
          <Link
            href={profile}
            className="block truncate text-sm font-medium text-ink underline-offset-4 hover:underline"
          >
            {post.author.displayName}
          </Link>
          <p className="truncate text-[0.8125rem] text-ink-muted">
            {whatTheyDid(type, post.experience, oneOf(type))}
            {publishedAt ? (
              <>
                {" · "}
                <time dateTime={publishedAt} title={formatFullDate(publishedAt)}>
                  {formatRelative(publishedAt, now)}
                </time>
              </>
            ) : null}
          </p>
        </div>
        {author && !author.following ? (
          <FollowButton
            quiet
            profileId={author.id}
            name={post.author.displayName}
            following={false}
            signedIn={signedIn}
          />
        ) : null}
        <SafetyMenu
          target={{ type: "recommendation", id: post.id, name: title }}
          person={post.author}
          signedIn={signedIn}
          size="sm"
          className="-mr-2"
        />
      </header>

      {quote ? (
        <div className="mt-4 grid gap-4">
          <figure className="border-l-2 border-line-strong pl-4 sm:pl-5">
            <blockquote className="font-serif text-[1.625rem] leading-[1.2] text-pretty break-words text-ink">
              <Link href={href} className="transition-colors hover:text-ink-muted">
                “{description ?? title}”
              </Link>
            </blockquote>
            {source ? (
              <figcaption className="mt-2.5 text-sm text-ink-muted">{source}</figcaption>
            ) : null}
          </figure>
          {words ? <FoldedText>{words}</FoldedText> : null}
        </div>
      ) : (
        <div
          className={cn(
            "mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 sm:gap-x-5",
            // The words start right under the title, however tall the cover is.
            beside && "sm:grid-rows-[auto_1fr]",
          )}
        >
          <Picture post={post} href={href} beside={beside} priority={priority} />
          {heading}
          {caption ? (
            <FoldedText className={cn("col-span-2 min-w-0", beside && "sm:col-span-1")}>
              {caption}
            </FoldedText>
          ) : words ? (
            <p
              className={cn(
                "col-span-2 line-clamp-3 min-w-0 text-sm leading-relaxed break-words text-ink-muted",
                beside && "sm:col-span-1",
              )}
            >
              {words}
            </p>
          ) : null}
        </div>
      )}

      <footer className="mt-3 -mb-1 flex items-center justify-between gap-3">
        <EngagementBar
          id={post.id}
          title={title}
          likes={post.likes}
          comments={post.comments}
          liked={liked}
          signedIn={signedIn}
          className="-ml-2"
        />
        <KeepButton post={post} copy={copy} asOf={now} signedIn={signedIn} />
      </footer>
    </article>
  );
}

export function PostCardSkeleton() {
  return (
    <div aria-hidden className="rounded-panel border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-center gap-2.5">
        <Skeleton className="size-10 rounded-full" />
        <div className="grid gap-2">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-3 w-44" />
        </div>
      </div>
      <div className="mt-4 flex gap-4 sm:gap-5">
        <Skeleton className="aspect-[2/3] w-24 shrink-0 rounded-card sm:w-32" />
        <div className="grid flex-1 content-start gap-2.5">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3.5 w-2/3" />
          <Skeleton className="mt-3 h-3.5 w-full" />
          <Skeleton className="h-3.5 w-4/5" />
        </div>
      </div>
    </div>
  );
}
