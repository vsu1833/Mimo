import { Compass, Users } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Rail } from "@/components/layout/rail";
import { buttonClasses } from "@/components/ui/button";
import { CardGrid } from "@/components/ui/card-grid";
import { ChipCount, ChipLink } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { COMMUNITY_PATH } from "@/features/community/paths";
import { GuideCard } from "@/features/guides/components/guide-card";
import { NewCollectionButton } from "@/features/library/components/new-collection-button";
import { ExploreMaps } from "@/features/maps/components/maps-discovery";
import { getInterest } from "@/features/profile/interests";
import type { Viewer } from "@/features/profile/types";
import {
  RecommendationGrid,
  RecommendationTile,
  type Engagement,
} from "@/features/publishing/components/recommendation-grid";
import type { PublicRecommendation } from "@/features/publishing/types";
import { ShareProfileButton } from "@/features/social/components/share-profile-button";
import { PersonCard } from "@/features/social/components/user-card";
import { formatCount, pluralize } from "@/lib/format";
import { attempt } from "../attempt";
import { exploreHref, isDistinctInterest, NO_FILTERS } from "../filters";
import { readCollections, readFacets, readFront, readPeople } from "../reads";
import {
  CollectionsSkeleton,
  ExploreSection,
  HeadingSkeleton,
  PART,
  PeopleSkeleton,
  SectionError,
  WallSkeleton,
} from "./parts";
import { RecommendationResults } from "./recommendation-results";

interface FrontProps {
  viewer: Viewer | null;
  basePath: string;
}

/**
 * Explore's front page: ways into everything people have published. What's new
 * and what suits someone is Community's to show, so it's only here for
 * visitors, who have no other place to read it. Parts without enough real
 * activity aren't shown, and no post is on the page twice.
 */
export async function ExploreFront({ viewer, basePath }: FrontProps) {
  const signedIn = Boolean(viewer);
  const front = await attempt("Explore", () => readFront(!signedIn));

  const collections = (
    <Suspense
      fallback={
        <div className={PART}>
          <HeadingSkeleton />
          <CollectionsSkeleton />
        </div>
      }
    >
      <PublicCollections basePath={basePath} signedIn={signedIn} />
    </Suspense>
  );
  const people = (
    <Suspense
      fallback={
        <div className={PART}>
          <HeadingSkeleton />
          <PeopleSkeleton />
        </div>
      }
    >
      <PeopleToFollow viewer={viewer} basePath={basePath} />
    </Suspense>
  );
  const maps = <ExploreMaps signedIn={signedIn} />;

  if (!front || front.isEmpty) {
    return (
      <>
        {front ? (
          <EmptyState
            className={PART}
            icon={Compass}
            title="Nothing to discover yet"
            description="Nobody else has shared anything yet. When people do, the best of it will be here."
            action={
              viewer ? (
                <>
                  <Link href="/community/yours" className={buttonClasses({ variant: "secondary" })}>
                    Share something of yours
                  </Link>
                  <ShareProfileButton username={viewer.username} />
                </>
              ) : undefined
            }
          />
        ) : (
          <SectionError what="posts" className={PART} />
        )}
        {collections}
        {people}
        {maps}
      </>
    );
  }

  const { sections, likedIds } = front;
  const engagement = { likedIds, signedIn };
  const all = (sort: string) => exploreHref(basePath, { view: "recommendations", sort });

  const trending = sections.trending.length ? (
    <ExploreSection
      id="trending-heading"
      title="Trending"
      description="Liked and talked about in the last few weeks"
      href={all("trending")}
      className={signedIn ? FIRST : undefined}
    >
      <RecommendationRail label="Trending" items={sections.trending} engagement={engagement} />
    </ExploreSection>
  ) : null;
  const popular = sections.popular.length ? (
    <ExploreSection
      id="popular-heading"
      title="Most liked"
      description="Of everything ever shared"
      href={all("popular")}
    >
      <RecommendationGrid recommendations={sections.popular} showAuthor engagement={engagement} />
    </ExploreSection>
  ) : null;
  const topics = (
    <Suspense fallback={null}>
      <Topics viewer={viewer} basePath={basePath} />
    </Suspense>
  );

  if (signedIn) {
    return (
      <>
        {trending}
        {sections.recent.length ? (
          <ExploreSection
            id="recent-heading"
            title="New posts"
            href={COMMUNITY_PATH}
            className={FIRST}
          >
            <RecommendationRail label="New posts" items={sections.recent} engagement={engagement} />
          </ExploreSection>
        ) : null}
        {collections}
        {people}
        {popular}
        {topics}
        {maps}
      </>
    );
  }

  return (
    <>
      {sections.for_you.length ? (
        <ExploreSection
          id="for-you-heading"
          title="A good place to start"
          description="What's new and what people like. Log in and it follows your interests."
          href={all("recent")}
          className={FIRST}
        >
          <RecommendationGrid
            recommendations={sections.for_you}
            showAuthor
            engagement={engagement}
          />
        </ExploreSection>
      ) : null}
      {trending}
      {collections}
      {people}
      {popular}
      {maps}
      {topics}
      {sections.recent.length ? (
        <ExploreSection id="recent-heading" title="Newest" href={all("recent")}>
          <RecommendationResults
            initial={{
              recommendations: sections.recent,
              likedIds,
              hasMore: front.hasMoreRecent,
              nextOffset: 0,
              asOf: front.asOf,
            }}
            sort="recent"
            filters={NO_FILTERS}
            signedIn={false}
            shownElsewhere={front.shownIds}
          />
        </ExploreSection>
      ) : null}
    </>
  );
}

/** Closer to the filters above it than the other parts are to each other. */
const FIRST = "mt-6 sm:mt-7";

function RecommendationRail({
  label,
  items,
  engagement,
}: {
  label: string;
  items: PublicRecommendation[];
  engagement: Engagement;
}) {
  return (
    <Rail label={label} className="items-stretch">
      {items.map((rec) => (
        <RecommendationTile
          key={rec.id}
          recommendation={rec}
          engagement={engagement}
          showAuthor
          wall="covers"
          className="w-40 sm:w-48"
        />
      ))}
    </Rail>
  );
}

/** Topics and interests that published recommendations are really about. */
async function Topics({ viewer, basePath }: FrontProps) {
  // The same as the row of kinds at the top reads, so it's only asked for once.
  const { query, types, topics, interest } = NO_FILTERS;
  const facets = await attempt("topics", () => readFacets({ query, types, topics, interest }));
  if (!facets) return <SectionError what="topics" className={PART} />;
  const mine = new Set<string>(viewer?.interests);
  const distinct = facets.interests.filter((facet) => isDistinctInterest(facet.id));
  const interests = [
    ...distinct.filter((facet) => mine.has(facet.id)),
    ...distinct.filter((facet) => !mine.has(facet.id)),
  ];
  const chips = [
    ...interests.map((facet) => ({
      key: `interest-${facet.id}`,
      label: getInterest(facet.id)!.label,
      total: facet.total,
      href: exploreHref(basePath, { view: "recommendations", interest: facet.id }),
    })),
    ...facets.topics.map((topic) => ({
      key: topic.key,
      label: topic.label,
      total: topic.total,
      href: exploreHref(basePath, { topics: [topic.key] }),
    })),
  ];
  if (!chips.length) return null;
  return (
    <ExploreSection id="topics-heading" title="Browse by topic">
      <ul className="flex flex-wrap gap-2">
        {chips.map((chip) => (
          <li key={chip.key} className="max-w-full">
            <ChipLink href={chip.href as Route} className="max-w-full">
              <span className="truncate">{chip.label}</span>
              <ChipCount label={pluralize(chip.total, "post")}>{formatCount(chip.total)}</ChipCount>
            </ChipLink>
          </li>
        ))}
      </ul>
    </ExploreSection>
  );
}

/** Public collections, newest first. */
async function PublicCollections({ basePath, signedIn }: { basePath: string; signedIn: boolean }) {
  const page = await attempt("collections", () => readCollections("recent", {}, { limit: 4 }));
  if (!page) return <SectionError what="collections" className={PART} />;
  return (
    <ExploreSection
      id="featured-heading"
      title="Collections"
      description="What people have put together"
      href={page.guides.length ? exploreHref(basePath, { view: "collections" }) : undefined}
    >
      {page.guides.length ? (
        <CardGrid layout="tiles" list aria-label="Collections">
          {page.guides.map((guide) => (
            <li key={guide.id} className="min-w-0">
              <GuideCard guide={guide} />
            </li>
          ))}
        </CardGrid>
      ) : (
        <EmptyState
          icon={Compass}
          title="No public collections yet"
          description="Be the first: put a few favorites together and let others see them."
          action={
            signedIn ? (
              <NewCollectionButton className={buttonClasses({ variant: "secondary" })} />
            ) : undefined
          }
          className="py-12"
        />
      )}
    </ExploreSection>
  );
}

/** Real people: never the viewer, and nobody they already follow. */
async function PeopleToFollow({ viewer, basePath }: FrontProps) {
  const page = await attempt("people", () => readPeople({ sort: "suggested", limit: 8 }));
  if (!page) return <SectionError what="people" className={PART} />;
  if (!page.people.length) {
    return viewer ? (
      <ExploreSection
        id="people-heading"
        title="People to follow"
        href={exploreHref(basePath, { view: "people", sort: "recent" })}
        linkLabel="Everyone"
      >
        <EmptyState
          icon={Users}
          title="No one new to suggest"
          description="You already follow everyone we'd suggest. Invite a friend whose taste you trust."
          action={<ShareProfileButton username={viewer.username} />}
          className="py-12"
        />
      </ExploreSection>
    ) : null;
  }
  return (
    <ExploreSection
      id="people-heading"
      title="People to follow"
      description={
        !viewer
          ? "Sharing what they love"
          : viewer.interests.length
            ? "They share your interests, or people you follow follow them"
            : "Active people you don't follow yet"
      }
      href={exploreHref(basePath, { view: "people" })}
    >
      <Rail label="People to follow" className="items-stretch">
        {page.people.map((person) => (
          <PersonCard
            key={person.id}
            person={person}
            viewerId={viewer?.id ?? null}
            className="w-68"
          />
        ))}
      </Rail>
    </ExploreSection>
  );
}

export function FrontSkeleton() {
  return (
    <div className="mt-6 sm:mt-7">
      <HeadingSkeleton />
      <WallSkeleton />
    </div>
  );
}
