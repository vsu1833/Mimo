import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Day } from "@/components/ui/day";
import { Photo } from "@/components/ui/photo";
import { formatFullDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PublicGuide } from "../types";

/** Whether it was edited on a later day than it was published. */
function updatedLater({ publishedAt, updatedAt }: Pick<PublicGuide, "publishedAt" | "updatedAt">) {
  return Boolean(
    publishedAt && updatedAt && formatFullDate(updatedAt) !== formatFullDate(publishedAt),
  );
}

/**
 * What someone put together to share, why, and who they are: the start of a
 * public collection's or map's page.
 */
export function StoryIntro({
  story,
  line,
  facts,
  thumbnail,
  actions,
  linked,
}: {
  story: Pick<PublicGuide, "title" | "description" | "author" | "publishedAt" | "updatedAt">;
  /** What it is, in a few words above the title. */
  line: ReactNode;
  /** After the date, such as how many people saved it. */
  facts?: string | null;
  /** A small picture beside the title, where a larger one isn't shown. */
  thumbnail?: string | null;
  actions?: ReactNode;
  /** False in the editor's preview, where links would lose changes. */
  linked: boolean;
}) {
  const later = updatedLater(story);
  const date = later ? story.updatedAt : story.publishedAt;
  const author = (
    <>
      <span aria-hidden className="flex shrink-0">
        <Avatar name={story.author.displayName} src={story.author.avatarUrl} size="md" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-ink underline-offset-4 group-hover/author:underline">
          {story.author.displayName}
        </span>
        <span className="block truncate text-[0.8125rem] text-ink-muted">
          {date ? (
            <>
              {later ? "Updated " : "Published "}
              <Day at={date} />
            </>
          ) : (
            `@${story.author.username}`
          )}
          {facts ? ` · ${facts}` : null}
        </span>
      </span>
    </>
  );
  const authorClasses = "flex max-w-full min-w-0 items-center gap-3 justify-self-start";

  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex min-w-0 items-start gap-4">
        {thumbnail ? (
          <span className="relative size-20 shrink-0 overflow-hidden rounded-card bg-surface-muted sm:size-24">
            <Photo src={thumbnail} fill sizes="6rem" preload className="object-cover" />
          </span>
        ) : null}
        <div className="min-w-0">
          <p className="text-[0.8125rem] text-ink-muted">{line}</p>
          <h1
            className={cn(
              "mt-1 font-serif leading-[1.1] font-normal tracking-normal text-balance break-words text-ink",
              thumbnail ? "text-[1.75rem] sm:text-[2rem]" : "text-[2rem] sm:text-[2.5rem]",
            )}
          >
            {story.title}
          </h1>
        </div>
      </div>
      {story.description ? (
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-pretty break-words whitespace-pre-line text-ink sm:text-base sm:leading-relaxed">
          {story.description}
        </p>
      ) : null}
      {linked ? (
        <Link
          href={`/u/${story.author.username}` as Route}
          className={cn(
            authorClasses,
            "group/author rounded-control focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink",
          )}
        >
          {author}
        </Link>
      ) : (
        <span className={authorClasses}>{author}</span>
      )}
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
