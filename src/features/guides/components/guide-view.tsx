import type { ReactNode } from "react";
import { BackLink, PageBar } from "@/components/layout/page-header";
import { CardGrid } from "@/components/ui/card-grid";
import { Photo } from "@/components/ui/photo";
import { tall, textHeight } from "@/components/ui/wall";
import { KeepButton } from "@/features/community/components/keep-button";
import type { OwnCopy } from "@/features/community/types";
import { naturalWallFor, wallFor } from "@/features/library/wall";
import {
  RecommendationCard,
  recommendationHeights,
} from "@/features/publishing/components/recommendation-card";
import { recommendationPath, type PublicRecommendation } from "@/features/publishing/types";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { groupEntries } from "../draft";
import type { GuideEntry, PublicGuide } from "../types";
import { StoryIntro } from "./story-intro";

/** Notes longer than this get the whole width of a phone. */
const LONG_NOTE = 90;

/** Who is reading, and what they have already of what's in it. */
export interface GuideReader {
  /** Null for visitors. */
  username: string | null;
  copies: Record<string, OwnCopy>;
  /** When that was looked up (the server's time, in ms). */
  asOf: number;
}

/** A post has a page of its own; what's only in here leads to the original. */
const leadsTo = (shown: PublicRecommendation) =>
  shown.onlyHere ? (shown.sourceUrl ?? undefined) : recommendationPath(shown.id);

/** What the author says about a pick, under it. */
const NOTE = { size: 14, line: 22.75, most: 12, beside: 14, run: 1.04 };

function Entries({
  entries,
  credit,
  linked,
  reader,
}: {
  entries: GuideEntry[];
  /** Say who recommended each, because it isn't always who made the collection. */
  credit: boolean;
  linked: boolean;
  reader?: GuideReader;
}) {
  const types = entries.map((entry) => entry.recommendation.type);
  // A long note, or one that unfolds, needs more room than a card on a wall has.
  const roomy = entries.some(
    ({ note, recommendation: { type, onlyHere } }) =>
      (note?.length ?? 0) > LONG_NOTE || (type === "note" && onlyHere),
  );
  const wall = roomy ? wallFor(types) : naturalWallFor(types);
  const keeps = (shown: PublicRecommendation) =>
    reader !== undefined && reader.username !== shown.author.username;

  const picks = entries.map(({ id, note, recommendation: shown }) => (
    <li
      key={id}
      className="min-w-0"
      style={
        wall === "masonry"
          ? tall(
              ...recommendationHeights(shown, { foot: credit, menu: keeps(shown) }),
              ...(note ? [10, textHeight(note, NOTE)] : []),
            )
          : undefined
      }
    >
      <RecommendationCard
        recommendation={shown}
        href={linked ? leadsTo(shown) : undefined}
        showAuthor={credit}
        wall={wall}
        actions={
          reader && keeps(shown) ? (
            <KeepButton
              compact
              post={shown}
              copy={reader.copies[shown.id]}
              asOf={reader.asOf}
              signedIn={reader.username !== null}
            />
          ) : undefined
        }
      />
      {note ? (
        <p className="mt-2.5 border-l-2 border-line-strong pl-3 text-sm leading-relaxed text-pretty break-words whitespace-pre-line text-ink">
          {note}
        </p>
      ) : null}
    </li>
  ));

  if (roomy) {
    return (
      <div className="@container">
        <ol className="grid items-start gap-x-3 gap-y-8 @md:grid-cols-2 @xl:gap-x-5 @xl:gap-y-10 @2xl:grid-cols-3 @5xl:grid-cols-4">
          {picks}
        </ol>
      </div>
    );
  }
  return (
    <CardGrid layout={wall} list="ordered" className="items-start">
      {picks}
    </CardGrid>
  );
}

/**
 * A public collection: what it is and who made it, then their picks in the
 * order they chose, under the headings they gave them. Also the editor's
 * preview (`linked={false}`), so the two can't drift apart.
 */
export function GuideView({
  guide,
  actions,
  menu,
  linked = true,
  reader,
}: {
  guide: Omit<PublicGuide, "id" | "slug" | "count" | "likes">;
  /** Under who made it, such as sharing. */
  actions?: ReactNode;
  /** At the top: editing it for its owner, reporting and blocking for others. */
  menu?: ReactNode;
  linked?: boolean;
  /** Lets them put what's in it in their own library. */
  reader?: GuideReader;
}) {
  const groups = groupEntries(guide.sections, guide.entries).filter(
    // An intro-only chapter still says something; an empty lead group doesn't.
    (group) => group.entries.length || group.section?.description,
  );
  const credit = guide.entries.some(
    (entry) => entry.recommendation.author.username !== guide.author.username,
  );
  // Without a cover of its own, the first picks are right below anyway.
  const { cover } = guide;

  return (
    <article>
      {linked ? (
        <PageBar back={<BackLink href="/explore">Explore</BackLink>}>{menu}</PageBar>
      ) : null}
      <header
        className={cn(
          linked && "mt-3 sm:mt-4",
          cover
            ? "grid items-center gap-5 md:grid-cols-2 md:gap-x-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-x-12"
            : "max-w-3xl",
        )}
      >
        {cover ? (
          <div className="relative aspect-[4/3] overflow-hidden rounded-card bg-surface-muted">
            <Photo
              src={cover.src}
              fill
              sizes="(min-width: 768px) 40vw, 100vw"
              preload
              className="object-cover"
            />
          </div>
        ) : null}
        <StoryIntro
          story={guide}
          line={
            guide.entries.length
              ? `Collection · ${pluralize(guide.entries.length, "pick")}`
              : "Collection"
          }
          actions={actions}
          linked={linked}
        />
      </header>

      {groups.map(({ section, entries }, index) => (
        <section
          key={section?.id ?? "lead"}
          aria-labelledby={`guide-section-${section?.id ?? "lead"}`}
          className={cn(
            "mt-10",
            (section || index === 0) && "border-t border-line pt-8",
            section && index > 0 && "sm:mt-14 sm:pt-10",
          )}
        >
          {section ? (
            <div className={cn("max-w-2xl", entries.length > 0 && "mb-6")}>
              <h2
                id={`guide-section-${section.id}`}
                className="font-serif text-[1.625rem] leading-tight font-normal tracking-normal text-balance break-words text-ink"
              >
                {section.title}
              </h2>
              {section.description ? (
                <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-pretty break-words whitespace-pre-line text-ink-muted">
                  {section.description}
                </p>
              ) : null}
            </div>
          ) : (
            <h2 id="guide-section-lead" className="sr-only">
              Picks
            </h2>
          )}
          {entries.length ? (
            <Entries entries={entries} credit={credit} linked={linked} reader={reader} />
          ) : null}
        </section>
      ))}

      {groups.some((group) => group.entries.length) ? null : (
        <p className="mt-10 border-t border-line pt-8 text-sm text-ink-muted">
          There&apos;s nothing to see in this collection yet.
        </p>
      )}
    </article>
  );
}
