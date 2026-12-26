import { Folder } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { CoverArt } from "@/components/ui/cover-art";
import { Skeleton } from "@/components/ui/skeleton";
import { wholeCard } from "@/components/ui/whole-card";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { guidePath, type GuideSummary } from "../types";

/** The cover of a public collection: the chosen picture, or its first few recommendations. */
export function GuideCover({
  guide,
  priority,
  className,
}: {
  guide: Pick<GuideSummary, "cover" | "previews">;
  priority?: boolean;
  className?: string;
}) {
  return (
    <CoverArt
      cover={guide.cover?.src ?? null}
      images={guide.previews}
      icon={Folder}
      priority={priority}
      className={className}
    />
  );
}

/** A public collection among others: its cover, what it's about and who made it. */
export function GuideCard({
  guide,
  showAuthor = true,
  priority,
  className,
}: {
  guide: GuideSummary;
  showAuthor?: boolean;
  priority?: boolean;
  className?: string;
}) {
  return (
    <article className={cn("relative min-w-0", className)}>
      <GuideCover guide={guide} priority={priority} />
      <h3 className="mt-2.5 line-clamp-2 text-sm leading-snug font-medium break-words text-ink">
        <Link href={guidePath(guide.slug) as Route} className={wholeCard}>
          {guide.title}
        </Link>
      </h3>
      {guide.description ? (
        <p className="mt-0.5 line-clamp-2 text-[0.8125rem] leading-relaxed break-words text-ink-muted">
          {guide.description}
        </p>
      ) : null}
      <CardAuthor author={showAuthor ? guide.author : null}>
        {guide.count ? pluralize(guide.count, "pick") : "Nothing to see yet"}
      </CardAuthor>
    </article>
  );
}

/** Who made a collection or map, with a fact about it, above the card's own link. */
export function CardAuthor({
  author,
  children,
}: {
  author: GuideSummary["author"] | null;
  children?: ReactNode;
}) {
  return (
    <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-ink-muted">
      {author ? (
        <>
          <Link
            href={`/u/${author.username}` as Route}
            className="relative z-10 flex min-w-0 items-center gap-1.5 rounded-full transition-colors hover:text-ink"
          >
            <Avatar name={author.displayName} src={author.avatarUrl} size="xs" />
            <span className="truncate" aria-hidden>
              {author.displayName}
            </span>
          </Link>
          {children ? (
            <span aria-hidden className="text-ink-subtle">
              ·
            </span>
          ) : null}
        </>
      ) : null}
      <span className="shrink-0">{children}</span>
    </p>
  );
}

export function GuideCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={className} aria-hidden>
      <Skeleton className="aspect-[4/3] w-full rounded-card" />
      <Skeleton className="mt-2.5 h-3.5 w-4/5" />
      <Skeleton className="mt-2 h-3 w-1/2" />
    </div>
  );
}
