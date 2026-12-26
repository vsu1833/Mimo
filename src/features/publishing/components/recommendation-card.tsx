import { ExternalLink } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { CardPicture } from "@/components/ui/card-picture";
import { FoldedText } from "@/components/ui/folded-text";
import { Rating } from "@/components/ui/rating";
import {
  atLeast,
  naturalRatio,
  pictureHeight,
  tall,
  textHeight,
  type Height,
} from "@/components/ui/wall";
import { wholeCard } from "@/components/ui/whole-card";
import { isLibraryType, itemTypeMeta } from "@/features/library/item-types";
import { isMediaType } from "@/features/library/tracker-schema";
import type { Wall } from "@/features/library/wall";
import { cn } from "@/lib/utils";
import { quoteSource, recommendationLine } from "../public-details";
import type { PublicRecommendation } from "../types";

/**
 * The name of what it's about, which leads to the post, or to the original
 * when there is no post (and nowhere in previews).
 */
function Name({
  href,
  outside,
  children,
}: {
  href?: string;
  outside?: boolean;
  children: ReactNode;
}) {
  if (!href) return children;
  if (outside) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc" className={wholeCard}>
        {children}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  return (
    <Link href={href as Route} className={wholeCard}>
      {children}
    </Link>
  );
}

/** Who shared it, leading to their profile (except in previews). */
function Author({ author, link }: { author: PublicRecommendation["author"]; link: boolean }) {
  const className = "flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-ink-muted";
  const body = (
    <>
      <Avatar name={author.displayName} src={author.avatarUrl} size="xs" />
      <span className="truncate" aria-hidden={link || undefined}>
        {author.displayName}
      </span>
    </>
  );
  if (!link) return <span className={className}>{body}</span>;
  return (
    <Link
      href={`/u/${author.username}` as Route}
      aria-label={`View ${author.displayName}'s profile`}
      className={cn(className, "relative z-10 rounded-full transition-colors hover:text-ink")}
    >
      {body}
    </Link>
  );
}

const SHAPES = { masonry: "natural", covers: "cover", wide: "wide", grid: "frame" } as const;

/** Among covers as tall as they are; in other rows in the shape of a photo. */
const PAPER = {
  masonry: "min-h-32",
  covers: "aspect-[2/3]",
  wide: "min-h-44",
  grid: "aspect-[4/5]",
} as const;

/** Words inside the edge of a card without a picture. */
const QUOTE = { size: 22, line: 26.84, most: 8, beside: 34 + 22, run: 0.735 };
const NAME = { size: 15, line: 20.63, most: 4, beside: 34 + 14, run: 1.06 };
const TEXT = { size: 13, line: 21.13, most: 6, beside: 34 + 14, run: 1.04 };

type CardRecommendation = Omit<PublicRecommendation, "likes" | "comments">;

/**
 * What's above each other in it on a wall (see `tall`): with a foot for who
 * shared it or what others think of it, and with a menu beside its name.
 */
export function recommendationHeights(
  rec: CardRecommendation,
  { foot, menu }: { foot: boolean; menu: boolean },
): Height[] {
  const { cover } = rec;
  const quote = rec.type === "quote";
  const size = cover?.width && cover.height ? { width: cover.width, height: cover.height } : null;
  const beside = menu ? 58 : 22;
  const top =
    cover && !quote
      ? [
          pictureHeight(naturalRatio(size, isMediaType(rec.type))),
          textHeight(rec.title, { size: 14, line: 19.25, most: 2, beside, run: 1.06 }),
          2,
        ]
      : [
          atLeast(
            128,
            // Its edge, and the line with what it is.
            62,
            quote
              ? textHeight(`“${rec.description ?? rec.title}”`, QUOTE)
              : textHeight(rec.title, NAME),
            ...(rec.description && !quote ? [6, textHeight(rec.description, TEXT)] : []),
          ),
        ];
  return [
    ...top,
    12 + 19.5,
    ...(rec.caption
      ? [
          6,
          textHeight(`“${rec.caption}”`, {
            size: 13,
            line: 21.13,
            most: 3,
            beside: beside + 14,
            run: 1.04,
          }),
        ]
      : []),
    foot ? 40 : 0,
  ];
}

/**
 * A post, in a grid or a row. It looks like a save in the library: photos fill
 * the card, covers are shown whole, quotes and anything without a picture are
 * set in type. Under it, what the person said about it and who they are.
 * Something that's only in a public collection isn't a post: it leads to the
 * original, and a note is read right here.
 */
export function RecommendationCard({
  recommendation: rec,
  href,
  showAuthor,
  badge,
  actions,
  footer,
  wall = "grid",
  priority,
  className,
}: {
  /** Counts aren't needed: engagement controls come in through `footer`. */
  recommendation: CardRecommendation;
  /** Where the card leads: the post, or the original if it isn't one. Omitted in previews. */
  href?: string;
  showAuthor?: boolean;
  /** Small label over the card (e.g. "Unpublished" for the owner). */
  badge?: ReactNode;
  /** The owner's menu, beside the title. */
  actions?: ReactNode;
  /** Beside the author, outside the card's link (e.g. Like and comments). */
  footer?: ReactNode;
  /** The kind of cards it stands among (see `Wall`). */
  wall?: Wall;
  priority?: boolean;
  className?: string;
}) {
  const quote = rec.type === "quote";
  const meta = itemTypeMeta[rec.type];
  const Icon = meta.icon;
  const { cover, onlyHere } = rec;
  const name = (
    <Name href={href} outside={onlyHere}>
      {rec.title}
    </Name>
  );
  /** All there is to it, so all of it can be read. */
  const text = onlyHere && rec.type === "note" && rec.description;

  return (
    <article
      className={cn("group/card relative flex min-w-0 flex-col", className)}
      style={
        wall === "masonry"
          ? tall(
              ...recommendationHeights(rec, {
                foot: Boolean(showAuthor || footer),
                menu: Boolean(actions),
              }),
            )
          : undefined
      }
    >
      {!quote && cover ? (
        <CardPicture
          src={cover.src}
          title={rec.title}
          size={cover.width && cover.height ? { width: cover.width, height: cover.height } : null}
          cover={isMediaType(rec.type)}
          shape={SHAPES[wall]}
          sizes={
            wall === "wide" ? "(min-width: 1024px) 22vw, (min-width: 640px) 32vw, 48vw" : undefined
          }
          priority={priority}
        >
          {badge ? <span className="absolute top-2 left-2">{badge}</span> : null}
        </CardPicture>
      ) : (
        <div
          className={cn(
            "relative flex flex-col overflow-hidden rounded-card border border-line bg-surface p-4 transition-colors duration-150 group-hover/card:border-line-strong",
            text ? "min-h-40" : PAPER[wall],
          )}
        >
          {badge ? <span className="mb-2 self-start">{badge}</span> : null}
          <span className="flex items-center gap-1.5 text-xs text-ink-subtle">
            <Icon className="size-3.5 shrink-0" aria-hidden />
            {meta.label}
          </span>
          {quote ? (
            <h3 className="mt-3 line-clamp-[8] font-serif text-[1.375rem] leading-[1.22] font-normal tracking-normal text-pretty break-words text-ink">
              <Name href={href} outside={onlyHere}>
                “{rec.description ?? rec.title}”
              </Name>
            </h3>
          ) : (
            <>
              <h3 className="mt-3 line-clamp-4 text-[0.9375rem] leading-snug break-words text-ink">
                {name}
              </h3>
              {text ? (
                <FoldedText className="mt-1.5" textClassName="text-[0.8125rem] text-ink-muted">
                  {text}
                </FoldedText>
              ) : rec.description ? (
                <p
                  className={cn(
                    "mt-1.5 text-[0.8125rem] leading-relaxed break-words text-ink-muted",
                    wall === "wide" ? "line-clamp-4" : "line-clamp-6",
                  )}
                >
                  {rec.description}
                </p>
              ) : null}
            </>
          )}
        </div>
      )}

      <div className="flex items-start gap-1 px-0.5 pt-3">
        <div className="min-w-0 flex-1">
          {!quote && cover ? (
            <h3 className="line-clamp-2 text-sm leading-snug font-bold break-words text-ink">
              {name}
            </h3>
          ) : null}
          <p
            className={cn(
              "flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-ink-muted",
              !quote && cover && "mt-0.5",
            )}
          >
            {rec.rating ? <Rating value={rec.rating} /> : null}
            <span className="truncate">
              {quote
                ? (quoteSource(rec.details) ?? meta.label)
                : onlyHere && rec.source && !isLibraryType(rec.type)
                  ? rec.source
                  : recommendationLine(rec.type, rec.details).join(" · ")}
            </span>
            {onlyHere && href ? (
              <ExternalLink className="size-3 shrink-0 text-ink-subtle" aria-hidden />
            ) : null}
          </p>
          {rec.caption ? (
            <p className="mt-1.5 line-clamp-3 text-[0.8125rem] leading-relaxed break-words text-ink">
              “{rec.caption}”
            </p>
          ) : null}
        </div>
        {!quote && cover ? (
          <span title={meta.label} className="flex shrink-0 text-ink-subtle">
            <Icon className="size-3.5" strokeWidth={1.75} aria-hidden />
            <span className="sr-only">{meta.label}</span>
          </span>
        ) : null}
        {actions ? <div className="relative z-10 -mt-1.5 shrink-0">{actions}</div> : null}
      </div>

      {showAuthor || footer ? (
        // At the bottom, in line with the cards beside it.
        <div className="mt-auto flex min-h-9 items-center justify-between gap-1 pt-1">
          {showAuthor ? <Author author={rec.author} link={Boolean(href)} /> : null}
          {footer}
        </div>
      ) : null}
    </article>
  );
}
