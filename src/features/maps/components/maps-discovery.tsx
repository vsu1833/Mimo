import { MapPin, MapPinned, SearchX } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Arriving } from "@/components/ui/arriving";
import { buttonClasses } from "@/components/ui/button";
import { CardGrid } from "@/components/ui/card-grid";
import { ChipCount, ChipLink } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { attempt } from "@/features/discovery/attempt";
import { ChipRow } from "@/features/discovery/components/filter-bar";
import {
  ExploreSection,
  HeadingSkeleton,
  PART,
  SectionError,
} from "@/features/discovery/components/parts";
import { SortControl } from "@/features/discovery/components/sort-control";
import { formatCount, pluralize } from "@/lib/format";
import { mapCategoryMeta } from "../categories";
import type { MapFacets } from "../data";
import { mapsHref, NO_MAP_FILTERS, type MapsState } from "../filters";
import { readMapFacets, readMaps, readMapsFront } from "../reads";
import type { MapSummary } from "../types";
import { MapCard, MapsSkeleton } from "./map-card";
import { MapList } from "./map-list";
import { NewMapButton } from "./new-map";

/** Community Maps: a front page, or a list narrowed to a place or a kind. */
export async function MapsDiscovery({
  state: asked,
  signedIn,
}: {
  state: MapsState & { filtered: boolean };
  signedIn: boolean;
}) {
  const { filtered, ...rest } = asked;
  // "People you follow" means nothing without an account.
  const state = { ...rest, following: rest.following && signedIn };
  const { category, destination, following } = state;
  const facets = await attempt("map filters", () =>
    readMapFacets({ category, destination, following }),
  );
  return (
    <>
      {facets ? <Categories state={state} filtered={filtered} facets={facets} /> : null}
      <Arriving
        key={filtered ? "list" : "front"}
        fallback={<MapsSkeleton count={8} className="mt-6" />}
      >
        {filtered ? (
          <MapResults state={state} signedIn={signedIn} facets={facets} />
        ) : (
          <MapsFrontPage signedIn={signedIn} facets={facets} />
        )}
      </Arriving>
    </>
  );
}

function Grid({ maps, label }: { maps: MapSummary[]; label: string }) {
  return (
    <CardGrid layout="tiles" list aria-label={label}>
      {maps.map((map) => (
        <li key={map.id} className="min-w-0">
          <MapCard map={map} />
        </li>
      ))}
    </CardGrid>
  );
}

/** What maps are about, in one row that stays put while the list changes. */
function Categories({
  state,
  filtered,
  facets,
}: {
  state: MapsState;
  filtered: boolean;
  facets: MapFacets;
}) {
  const categories = [
    ...facets.categories.map(({ key }) => key),
    ...(state.category && !facets.categories.some(({ key }) => key === state.category)
      ? [state.category]
      : []),
  ];
  if (!categories.length) return null;
  const href = (change: Partial<MapsState>) => mapsHref({ ...state, ...change }) as Route;
  return (
    <ChipRow label="Filter by category">
      {filtered ? (
        <ChipLink href={href({ category: null })} active={!state.category} scroll={false}>
          All kinds
        </ChipLink>
      ) : null}
      {categories.map((key) => {
        const active = state.category === key;
        return (
          <ChipLink
            key={key}
            href={href({ category: active ? null : key })}
            active={active}
            scroll={false}
          >
            {mapCategoryMeta[key].label}
          </ChipLink>
        );
      })}
    </ChipRow>
  );
}

/** Links to the maps of each destination. */
export function DestinationChips({
  destinations,
  state = {},
}: {
  destinations: MapFacets["destinations"];
  state?: Partial<MapsState>;
}) {
  return (
    <ul className="flex flex-wrap gap-2">
      {destinations.map((place) => (
        <li key={place.key} className="max-w-full min-w-0">
          <ChipLink
            href={mapsHref({ ...state, destination: place.key }) as Route}
            className="max-w-full"
          >
            <MapPin aria-hidden />
            <span className="truncate">{place.label}</span>
            <ChipCount label={pluralize(place.total, "map")}>{formatCount(place.total)}</ChipCount>
          </ChipLink>
        </li>
      ))}
    </ul>
  );
}

async function MapsFrontPage({
  signedIn,
  facets,
}: {
  signedIn: boolean;
  facets: MapFacets | null;
}) {
  const front = await attempt("maps", () => readMapsFront(signedIn));
  if (!front) return <SectionError what="maps" className="mt-8" />;
  const { featured, following, popular, recent } = front.sections;
  if (![featured, following, popular, recent].some((maps) => maps.length)) {
    return (
      <EmptyState
        className="mt-8"
        icon={MapPinned}
        title="No maps have been published yet"
        description="When someone gathers their favourite places into a map, you'll find it here. Yours could be the first."
        action={<NewMapButton signedIn={signedIn} />}
      />
    );
  }
  const sections = [
    {
      id: "featured-maps-heading",
      title: "Worth a look",
      description: "Well filled, with pictures and pins to explore",
      maps: featured,
    },
    {
      id: "following-maps-heading",
      title: "From people you follow",
      maps: following,
      href: mapsHref({ following: true }),
    },
    {
      id: "popular-maps-heading",
      title: "Most saved",
      maps: popular,
      href: mapsHref({ sort: "popular" }),
    },
    {
      id: "recent-maps-heading",
      title: "Newest",
      maps: recent,
      href: front.hasMore ? mapsHref({ sort: "recent" }) : undefined,
      linkLabel: "All maps",
    },
  ].filter(({ maps }) => maps.length);

  return (
    <>
      {sections.map(({ maps, ...section }, index) => (
        <ExploreSection
          key={section.id}
          {...section}
          className={index === 0 ? "mt-6 sm:mt-7" : undefined}
        >
          <Grid maps={maps} label={section.title} />
        </ExploreSection>
      ))}
      {facets?.destinations.length ? (
        <ExploreSection id="destinations-heading" title="Browse by destination">
          <DestinationChips destinations={facets.destinations} />
        </ExploreSection>
      ) : null}
    </>
  );
}

const SORTS = [
  { value: "recent", label: "Newest" },
  { value: "popular", label: "Most saved" },
] as const;

async function MapResults({
  state,
  signedIn,
  facets,
}: {
  state: MapsState;
  signedIn: boolean;
  facets: MapFacets | null;
}) {
  const { sort, ...filters } = state;
  const page = await attempt("maps", () => readMaps(sort, filters));
  const destination = filters.destination
    ? (facets?.destinations.find((place) => place.key === filters.destination)?.label ??
      filters.destination)
    : null;
  const category = filters.category ? mapCategoryMeta[filters.category].label : null;
  const heading = [category ?? "Maps", destination].filter(Boolean).join(" in ");
  const href = (change: Partial<MapsState>) => mapsHref({ ...state, ...change });
  // Places to narrow this kind of map to, until one is chosen.
  const elsewhere = filters.destination ? [] : (facets?.destinations ?? []);

  return (
    <section aria-labelledby="maps-heading">
      <div className="mt-3 mb-4 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="maps-heading" className="min-w-0 text-base break-words">
          {heading}
        </h2>
        <div className="-mr-2.5 ml-auto flex items-center">
          <SortControl
            label="Sort maps"
            value={sort}
            options={SORTS.map((option) => ({ ...option, href: href({ sort: option.value }) }))}
          />
        </div>
      </div>
      {signedIn || filters.destination ? (
        <div
          className="group/chips -mt-2 mb-5 flex flex-wrap gap-2"
          role="group"
          aria-label="More filters"
        >
          {filters.destination ? (
            <ChipLink href={href({ destination: null }) as Route} active scroll={false}>
              <MapPin aria-hidden />
              <span className="truncate">{destination}</span>
              <span className="sr-only">, show maps of anywhere</span>
            </ChipLink>
          ) : null}
          {signedIn ? (
            <ChipLink
              href={href({ following: !filters.following }) as Route}
              active={filters.following}
              scroll={false}
            >
              People you follow
            </ChipLink>
          ) : null}
        </div>
      ) : null}
      {!page ? (
        <SectionError what="maps" />
      ) : page.maps.length ? (
        <MapList
          key={mapsHref(state)}
          initial={page}
          source={{ kind: "discover", sort, filters }}
        />
      ) : (
        <EmptyState
          icon={SearchX}
          title="No maps here yet"
          description={
            filters.following
              ? "Nobody you follow has published a map like this."
              : "Nobody has published a map like this."
          }
          action={
            <Link
              href={mapsHref({ ...NO_MAP_FILTERS, sort: "recent" }) as Route}
              className={buttonClasses({ variant: "secondary" })}
            >
              See all maps
            </Link>
          }
        />
      )}
      {elsewhere.length ? (
        <ExploreSection id="destinations-heading" title="Narrow to a destination">
          <DestinationChips destinations={elsewhere} state={state} />
        </ExploreSection>
      ) : null}
    </section>
  );
}

/** Community Maps on Explore: a few maps, and the way to the rest. */
export function ExploreMaps({ signedIn }: { signedIn: boolean }) {
  return (
    <Suspense
      fallback={
        <div className={PART}>
          <HeadingSkeleton />
          <MapsSkeleton />
        </div>
      }
    >
      <ExploreMapsSection signedIn={signedIn} />
    </Suspense>
  );
}

const ON_EXPLORE = 4;

async function ExploreMapsSection({ signedIn }: { signedIn: boolean }) {
  const [featured, recent] = await Promise.all([
    attempt("featured maps", () => readMaps("featured", {}, { limit: ON_EXPLORE })),
    attempt("maps", () => readMaps("recent", {}, { limit: ON_EXPLORE })),
  ]);
  const section = {
    id: "community-maps-heading",
    title: "Maps",
    description: "Places people love, gathered to explore",
  };
  if (!recent) return <SectionError what="maps" className={PART} />;
  // Well-furnished maps first, then the newest, each once.
  const maps = [
    ...new Map(
      [...(featured?.maps ?? []), ...recent.maps].map((map) => [map.id, map] as const),
    ).values(),
  ].slice(0, ON_EXPLORE);
  if (!maps.length) {
    return (
      <ExploreSection {...section}>
        <EmptyState
          icon={MapPinned}
          title="No maps yet"
          description="Nobody has published a map yet. Gather a few places and make the first."
          action={<NewMapButton variant="secondary" signedIn={signedIn} />}
          className="py-12"
        />
      </ExploreSection>
    );
  }
  return (
    <ExploreSection {...section} href="/maps">
      <Grid maps={maps} label="Maps" />
    </ExploreSection>
  );
}
