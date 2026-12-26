"use client";

import { Heart, MessageCircle } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useToast } from "@/components/ui/toast";
import { recommendationPath } from "@/features/publishing/types";
import { formatCount, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { commentCounts, likeStore } from "../stores";

type Size = "sm" | "md";

const pill = (size: Size) =>
  cn(
    "relative z-10 inline-flex shrink-0 items-center rounded-control tabular-nums transition-colors",
    size === "sm"
      ? "h-8 gap-1.5 px-2 text-[0.8125rem] pointer-coarse:h-10"
      : "h-9 gap-2 px-2.5 text-sm pointer-coarse:h-11",
  );
const iconSize = (size: Size) => (size === "sm" ? "size-4" : "size-[1.125rem]");

/**
 * Like toggle for a recommendation. Shows the result at once and keeps every
 * Like button and count for the same recommendation in step; rapid clicks
 * settle on the last one. Signed-out visitors are sent to sign in and come
 * back to the recommendation.
 */
export function LikeButton({
  id,
  title,
  liked: initialLiked,
  likes,
  signedIn,
  size = "sm",
  className,
}: {
  id: string;
  title: string;
  liked: boolean;
  likes: number;
  signedIn: boolean;
  size?: Size;
  className?: string;
}) {
  const toast = useToast();
  const entry = likeStore.useEntry(id);
  const liked = entry?.on ?? initialLiked;
  const count = entry?.count ?? likes;
  const label = `Like ${title} (${pluralize(count, "like")})`;
  const body = (
    <>
      <Heart
        className={cn(
          iconSize(size),
          "transition-transform duration-200 ease-out-soft",
          liked && "scale-110 fill-current text-accent",
        )}
        strokeWidth={liked ? 0 : 1.75}
        aria-hidden
      />
      {count > 0 ? <span>{formatCount(count)}</span> : null}
    </>
  );
  const tone = cn("hover:bg-surface-muted hover:text-ink", liked ? "text-ink" : "text-ink-muted");

  if (!signedIn) {
    return (
      <Link
        href={`/login?next=${encodeURIComponent(recommendationPath(id))}` as Route}
        aria-label={label}
        className={cn(pill(size), tone, className)}
      >
        {body}
      </Link>
    );
  }

  const onClick = async () => {
    const outcome = await likeStore.request(id, !liked, { on: initialLiked, count: likes });
    if (outcome && !outcome.ok) {
      toast({ title: "That didn't work", description: outcome.error, tone: "error" });
    }
  };

  return (
    <button
      type="button"
      aria-pressed={liked}
      aria-label={label}
      aria-busy={entry?.pending || undefined}
      onClick={onClick}
      className={cn(pill(size), tone, className)}
    >
      {body}
    </button>
  );
}

/** Comment count that links to the conversation on the recommendation page. */
export function CommentsLink({
  id,
  title,
  comments,
  size = "sm",
  className,
}: {
  id: string;
  title: string;
  comments: number;
  size?: Size;
  className?: string;
}) {
  const count = commentCounts.useCount(id, comments);
  return (
    <Link
      href={`${recommendationPath(id)}#comments` as Route}
      aria-label={`${pluralize(count, "comment")} on ${title}`}
      className={cn(pill(size), "text-ink-muted hover:bg-surface-muted hover:text-ink", className)}
    >
      <MessageCircle className={iconSize(size)} strokeWidth={1.75} aria-hidden />
      {count > 0 ? <span>{formatCount(count)}</span> : null}
    </Link>
  );
}

/** Like and comment controls under a recommendation card. */
export function EngagementBar({
  id,
  title,
  likes,
  comments,
  liked,
  signedIn,
  size = "sm",
  quiet = false,
  className,
}: {
  id: string;
  title: string;
  likes: number;
  comments: number;
  liked: boolean;
  signedIn: boolean;
  size?: Size;
  /** On small cards, which lead to the comments anyway: only once there are some. */
  quiet?: boolean;
  className?: string;
}) {
  const commented = commentCounts.useCount(id, comments) > 0;
  return (
    <div className={cn("relative z-10 flex shrink-0 items-center", className)}>
      <LikeButton
        id={id}
        title={title}
        liked={liked}
        likes={likes}
        signedIn={signedIn}
        size={size}
      />
      {quiet && !commented ? null : (
        <CommentsLink id={id} title={title} comments={comments} size={size} />
      )}
    </div>
  );
}
