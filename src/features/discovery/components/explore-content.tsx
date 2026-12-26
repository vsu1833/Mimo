import { Suspense } from "react";
import { Arriving } from "@/components/ui/arriving";
import { Skeleton } from "@/components/ui/skeleton";
import { EXPLORE_PATH } from "@/features/auth/routes";
import type { Viewer } from "@/features/profile/types";
import { cn } from "@/lib/utils";
import { attempt } from "../attempt";
import { exploreParams, type ExploreState } from "../filters";
import { readFacets } from "../reads";
import { ExploreFront, FrontSkeleton } from "./explore-front";
import { ExploreResults, ResultsSkeleton } from "./explore-results";
import { ExploreSearch } from "./explore-search";
import { ExploreTabs } from "./explore-tabs";
import { InterestRow, TypeRow } from "./filter-bar";

interface ExploreProps {
  state: ExploreState;
  /** Null for signed-out visitors, on `/discover`. */
  viewer: Viewer | null;
  basePath: string;
}

/** What typing in the search box keeps from the current address. */
function paramsToKeep(state: ExploreState) {
  // Asked as if already searching, so the current view is spelled out.
  return { ...exploreParams({ ...state, query: state.query || "?" }), q: null };
}

/**
 * Explore, for the app and for visitors. The search box, the tabs and the
 * kinds of things stay where they are while what's under them changes.
 */
export function ExploreContent(props: ExploreProps) {
  const { state, viewer, basePath } = props;
  return (
    <>
      <ExploreSearch
        query={state.query}
        params={paramsToKeep(state)}
        inApp={basePath === EXPLORE_PATH}
      />
      <ExploreTabs signedIn={Boolean(viewer)} state={state} />
      {state.view === "all" ? null : state.view === "people" ? (
        <div className="mt-4">
          <InterestRow state={state} basePath={basePath} viewerInterests={viewer?.interests} />
        </div>
      ) : (
        <div className="mt-4 empty:hidden">
          <Suspense fallback={<TypesSkeleton />}>
            <Types state={state} basePath={basePath} />
          </Suspense>
        </div>
      )}
      {/* Another kind of list shows that it's loading. Within one, what was
          there stays until the next results are ready. */}
      <Arriving
        key={state.view ?? "front"}
        fallback={state.view ? <ResultsSkeleton view={state.view} /> : <FrontSkeleton />}
      >
        {state.view ? <ExploreResults {...props} /> : <ExploreFront {...props} />}
      </Arriving>
    </>
  );
}

async function Types({ state, basePath }: Omit<ExploreProps, "viewer">) {
  const collections = state.view === "collections";
  const facets = await attempt("types", () =>
    // Counts are of recommendations; for collections they only say what there is.
    readFacets(collections ? { topics: state.topics } : filtersOf(state)),
  );
  // The page works without these.
  if (!facets) return null;
  return <TypeRow state={state} basePath={basePath} facets={facets} counts={!collections} />;
}

function filtersOf({ query, types, topics, interest }: ExploreState) {
  return { query, types, topics, interest };
}

function TypesSkeleton() {
  return (
    <div aria-hidden className="flex gap-2 overflow-hidden">
      {["w-20", "w-24", "w-22", "w-20", "w-24", "w-20"].map((width, index) => (
        <Skeleton key={index} className={`h-8 shrink-0 rounded-full ${width}`} />
      ))}
    </div>
  );
}

export function ExploreSkeleton({ inApp = false }: { inApp?: boolean }) {
  return (
    <div role="status" aria-label="Loading Explore">
      <Skeleton
        className={cn("mt-3 h-10 w-full rounded-control", inApp ? "md:hidden" : "max-w-xl")}
      />
      <ExploreTabs signedIn={inApp} />
      <div className="mt-4">
        <TypesSkeleton />
      </div>
      <FrontSkeleton />
    </div>
  );
}
