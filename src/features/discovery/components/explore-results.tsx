import { Compass, Folder, SearchX, TrendingUp, UserRoundSearch } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getInterest } from "@/features/profile/interests";
import type { Viewer } from "@/features/profile/types";
import { PeopleList } from "@/features/social/components/people-list";
import type { DiscoverSort } from "@/features/social/people";
import { pluralize } from "@/lib/format";
import { attempt } from "../attempt";
import { countMatching } from "../data";
import {
  collectionSort,
  describeFilters,
  exploreHref,
  NO_FILTERS,
  peopleSort,
  recommendationSort,
  type CollectionSort,
  type ExploreState,
  type ExploreView,
  type RecommendationSort,
} from "../filters";
import { readCollections, readFacets, readPeople, readRecommendations } from "../reads";
import { CollectionResults } from "./collection-results";
import { ActiveFilters, Topics } from "./filter-bar";
import {
  CollectionsSkeleton,
  ExploreSection,
  PeopleSkeleton,
  SectionError,
  WallSkeleton,
} from "./parts";
import { RecommendationResults } from "./recommendation-results";
import { SortControl } from "./sort-control";

interface ResultsProps {
  state: ExploreState;
  viewer: Viewer | null;
  basePath: string;
}

/** Search and browsing: one kind of thing at a time, or a bit of each. */
export function ExploreResults(props: ResultsProps) {
  switch (props.state.view) {
    case "people":
      return <PeopleResults {...props} />;
    case "collections":
      return <CollectionsView {...props} />;
    case "all":
      return <Overview {...props} />;
    default:
      return <RecommendationsView {...props} />;
  }
}

/** How much there is, with how it's narrowed and ordered beside it. */
function ListBar({
  title,
  detail,
  children,
}: {
  /** Named for screen readers; the tab above says it for everyone else. */
  title: string;
  detail: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="mt-3 mb-4 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h2 id="results-heading" className="sr-only">
        {title}
      </h2>
      <p className="min-w-0 text-sm break-words text-ink-muted" aria-live="polite">
        {detail}
      </p>
      <div className="-mr-2.5 ml-auto flex items-center">{children}</div>
    </div>
  );
}

const SORT_LABELS: Record<RecommendationSort, string> = {
  relevance: "Best match",
  for_you: "For you",
  trending: "Trending",
  popular: "Most liked",
  recent: "Newest",
};

async function RecommendationsView({ state, viewer, basePath }: ResultsProps) {
  const sort = recommendationSort(state, Boolean(viewer));
  const filters = filtersOf(state);
  const [page, facets] = await Promise.all([
    attempt("recommendations", () => readRecommendations(sort, filters)),
    attempt("filters", () => readFacets(filters)),
  ]);
  const sorts: RecommendationSort[] = [
    ...(state.query ? (["relevance"] as const) : []),
    ...(viewer ? (["for_you"] as const) : []),
    "recent",
    "trending",
    "popular",
  ];
  // Trending and For you leave some matches out, so a total would mislead.
  const complete = sort !== "trending" && sort !== "for_you";
  const total = facets && complete ? countMatching(facets, state.types) : null;
  const labels = new Map(facets?.topics.map((topic) => [topic.key, topic.label]));
  const narrowed = describeFilters(state, labels);

  return (
    <section aria-labelledby="results-heading">
      <ListBar title="Posts" detail={total === null ? null : pluralize(total, "post")}>
        <Topics
          state={state}
          basePath={basePath}
          facets={facets}
          counts
          viewerInterests={viewer?.interests}
        />
        <SortControl
          label="Sort posts"
          value={sort}
          options={sorts.map((value) => ({
            value,
            label: SORT_LABELS[value],
            href: exploreHref(basePath, { ...state, view: "recommendations", sort: value }),
          }))}
        />
      </ListBar>
      <Applied state={state} basePath={basePath} facets={facets} />
      {!page ? (
        <SectionError what="posts" />
      ) : page.recommendations.length ? (
        <RecommendationResults
          initial={page}
          sort={sort}
          filters={filters}
          signedIn={Boolean(viewer)}
        />
      ) : (
        <NoRecommendations state={state} basePath={basePath} sort={sort} narrowed={narrowed} />
      )}
    </section>
  );
}

function Applied(props: Parameters<typeof ActiveFilters>[0]) {
  return (
    <div className="-mt-3 mb-5 empty:hidden">
      <ActiveFilters {...props} />
    </div>
  );
}

function filtersOf({ query, types, topics, interest }: ExploreState) {
  return { query, types, topics, interest };
}

function NoRecommendations({
  state,
  basePath,
  sort,
  narrowed,
}: {
  state: ExploreState;
  basePath: string;
  sort: RecommendationSort;
  narrowed: string;
}) {
  if (sort === "trending") {
    return (
      <EmptyState
        icon={TrendingUp}
        title="Nothing trending right now"
        description="Trending only counts real likes and comments from the last few weeks, and there aren't any here yet."
        action={
          <Link
            href={exploreHref(basePath, { ...state, sort: "recent" }) as Route}
            className={buttonClasses({ variant: "secondary" })}
          >
            See the newest
          </Link>
        }
      />
    );
  }
  return (
    <EmptyState
      icon={narrowed ? SearchX : Compass}
      title={narrowed ? "No posts match" : "Nothing here yet"}
      description={
        narrowed
          ? `Nobody has shared anything for ${narrowed} yet.`
          : "When people share something, it'll be here."
      }
      action={narrowed ? <ClearLinks state={state} basePath={basePath} /> : undefined}
    />
  );
}

/** Ways out of an empty result, without losing the rest. */
function ClearLinks({ state, basePath }: { state: ExploreState; basePath: string }) {
  const filtered = state.types.length || state.topics.length || state.interest;
  return (
    <>
      {filtered ? (
        <Link
          href={exploreHref(basePath, { ...state, types: [], topics: [], interest: null }) as Route}
          className={buttonClasses({ variant: "secondary" })}
        >
          Clear filters
        </Link>
      ) : null}
      <Link href={basePath as Route} className={buttonClasses({ variant: "ghost" })}>
        Back to Explore
      </Link>
    </>
  );
}

const PEOPLE_SORTS: { value: DiscoverSort; label: string }[] = [
  { value: "suggested", label: "Suggested" },
  { value: "active", label: "Recently active" },
  { value: "popular", label: "Popular" },
  { value: "recent", label: "New" },
];

async function PeopleResults({ state, viewer, basePath }: ResultsProps) {
  const sort = peopleSort(state);
  const { query, interest } = state;
  const page = await attempt("people", () => readPeople({ query, interest, sort }));
  return (
    <section aria-labelledby="results-heading">
      <ListBar title="People" detail={query ? `Matching “${query}”` : null}>
        {query ? null : (
          <SortControl
            label="Sort people"
            value={sort}
            options={PEOPLE_SORTS.map((option) => ({
              ...option,
              href: exploreHref(basePath, { ...state, view: "people", sort: option.value }),
            }))}
          />
        )}
      </ListBar>
      {page ? (
        <PeopleList
          source={{ kind: "discover", query, interest, sort }}
          initial={page.people}
          hasMore={page.hasMore}
          viewerId={viewer?.id ?? null}
          variant="card"
          label="People"
          empty={
            <EmptyState
              icon={UserRoundSearch}
              title={
                query || interest
                  ? "No one matches"
                  : sort === "suggested" && viewer
                    ? "You follow everyone we'd suggest"
                    : "Nobody here yet"
              }
              description={
                query
                  ? `Nobody's name, @username or interests match “${query}”.`
                  : interest
                    ? `Nobody lists ${getInterest(interest)?.label.toLowerCase()} as an interest yet.`
                    : sort === "popular"
                      ? "Nobody has followers yet. Popularity here only counts real follows."
                      : "Try another way of sorting."
              }
            />
          }
        />
      ) : (
        <SectionError what="people" />
      )}
    </section>
  );
}

const COLLECTION_SORT_LABELS: Record<CollectionSort, string> = {
  relevance: "Best match",
  recent: "Newest",
  popular: "Most liked picks",
};

async function CollectionsView({ state, viewer, basePath }: ResultsProps) {
  const sort = collectionSort(state);
  const filters = filtersOf(state);
  const [page, facets] = await Promise.all([
    attempt("collections", () => readCollections(sort, filters)),
    // What recommendations are about; without the search, which is for titles.
    attempt("filters", () => readFacets({ types: state.types, topics: state.topics })),
  ]);
  const labels = new Map(facets?.topics.map((topic) => [topic.key, topic.label]));
  const narrowed = describeFilters(state, labels);
  const sorts: CollectionSort[] = [
    ...(state.query ? (["relevance"] as const) : []),
    "recent",
    "popular",
  ];
  return (
    <section aria-labelledby="results-heading">
      <ListBar
        title="Collections"
        detail={state.query ? `Matching “${state.query}”` : "Guides people have curated"}
      >
        <Topics
          state={state}
          basePath={basePath}
          facets={facets}
          counts={false}
          viewerInterests={viewer?.interests}
        />
        <SortControl
          label="Sort collections"
          value={sort}
          options={sorts.map((value) => ({
            value,
            label: COLLECTION_SORT_LABELS[value],
            href: exploreHref(basePath, { ...state, view: "collections", sort: value }),
          }))}
        />
      </ListBar>
      <Applied state={state} basePath={basePath} facets={facets} />
      {!page ? (
        <SectionError what="collections" />
      ) : page.guides.length ? (
        <CollectionResults initial={page} sort={sort} filters={filters} />
      ) : (
        <EmptyState
          icon={Folder}
          title={narrowed ? "No collections match" : "No public collections yet"}
          description={
            narrowed
              ? `There's no public collection for ${narrowed} yet.`
              : "Once someone makes one, it will be here."
          }
          action={narrowed ? <ClearLinks state={state} basePath={basePath} /> : undefined}
        />
      )}
    </section>
  );
}

/** A search across everything: the best few of each kind. */
async function Overview({ state, viewer, basePath }: ResultsProps) {
  const { query, interest } = state;
  const filters = filtersOf(state);
  const [recommendations, people, collections] = await Promise.all([
    attempt("recommendations", () => readRecommendations("relevance", filters, { limit: 10 })),
    attempt("people", () => readPeople({ query, interest, limit: 4 })),
    attempt("collections", () => readCollections("relevance", filters, { limit: 4 })),
  ]);
  const view = (next: ExploreView) => exploreHref(basePath, { ...state, view: next, sort: null });
  const nothing =
    recommendations?.recommendations.length === 0 &&
    people?.people.length === 0 &&
    collections?.guides.length === 0;

  return (
    <div className="pt-1">
      <p className="sr-only" role="status">
        {[
          pluralize(recommendations?.recommendations.length ?? 0, "post"),
          pluralize(people?.people.length ?? 0, "person", "people"),
          pluralize(collections?.guides.length ?? 0, "collection"),
        ].join(", ")}{" "}
        shown for “{query}”
      </p>
      <ActiveFilters state={state} basePath={basePath} facets={null} withTypes />
      {nothing ? (
        <EmptyState
          className="mt-8"
          icon={SearchX}
          title={`Nothing found for “${query}”`}
          description="Try fewer or different words. Search looks through posts, people and public collections."
          action={<ClearLinks state={state} basePath={basePath} />}
        />
      ) : null}

      {!recommendations ? (
        <SectionError what="posts" className="mt-6" />
      ) : recommendations.recommendations.length ? (
        <ExploreSection
          id="found-posts"
          title="Posts"
          href={recommendations.hasMore ? view("recommendations") : undefined}
          className="mt-6 sm:mt-6"
        >
          <RecommendationResults
            initial={{ ...recommendations, hasMore: false }}
            sort="relevance"
            filters={filters}
            signedIn={Boolean(viewer)}
          />
        </ExploreSection>
      ) : null}

      {!people ? (
        <SectionError what="people" className="mt-10" />
      ) : people.people.length ? (
        <ExploreSection
          id="found-people"
          title="People"
          href={people.hasMore ? view("people") : undefined}
        >
          <PeopleList
            source={{ kind: "discover", query, interest, sort: "suggested" }}
            initial={people.people}
            hasMore={false}
            viewerId={viewer?.id ?? null}
            variant="row"
            label="People"
            empty={null}
          />
        </ExploreSection>
      ) : null}

      {!collections ? (
        <SectionError what="collections" className="mt-10" />
      ) : collections.guides.length ? (
        <ExploreSection
          id="found-collections"
          title="Collections"
          href={collections.hasMore ? view("collections") : undefined}
        >
          <CollectionResults
            initial={{ ...collections, hasMore: false }}
            sort="relevance"
            filters={NO_FILTERS}
          />
        </ExploreSection>
      ) : null}
    </div>
  );
}

export function ResultsSkeleton({ view }: { view: ExploreView }) {
  return (
    <>
      <div className="mt-3 mb-4 flex h-9 items-center" aria-hidden>
        <Skeleton className="h-3.5 w-36" />
      </div>
      {view === "people" ? (
        <PeopleSkeleton />
      ) : view === "collections" ? (
        <CollectionsSkeleton />
      ) : (
        <WallSkeleton />
      )}
    </>
  );
}
