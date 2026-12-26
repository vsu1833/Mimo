import { TabLinks } from "@/components/ui/tab-links";
import { EXPLORE_PATH, PUBLIC_EXPLORE_PATH } from "@/features/auth/routes";
import { exploreHref, NO_FILTERS, type ExploreState, type ExploreView } from "../filters";

/** The front page and each kind of thing; for a search, a bit of everything first. */
export function ExploreTabs({
  signedIn,
  state = NO_FILTERS,
  maps = false,
}: {
  signedIn: boolean;
  state?: ExploreState;
  /** On Community Maps, which is a page of its own. */
  maps?: boolean;
}) {
  const basePath = signedIn ? EXPLORE_PATH : PUBLIC_EXPLORE_PATH;
  const first: { view: ExploreView | null; label: string } = state.query
    ? { view: "all", label: "Everything" }
    : { view: null, label: "Overview" };
  const views: { view: ExploreView | null; label: string }[] = [
    first,
    { view: "recommendations", label: "Posts" },
    { view: "collections", label: "Collections" },
    { view: "people", label: "People" },
  ];
  return (
    <TabLinks
      label="Explore"
      className="mt-3"
      items={[
        ...views.map(({ view, label }) => ({
          label,
          // Sorts differ per kind; the search and filters carry over.
          href: view ? exploreHref(basePath, { ...state, view, sort: null }) : basePath,
          active: !maps && state.view === view,
        })),
        ...(state.query ? [] : [{ label: "Maps", href: "/maps", active: maps }]),
      ]}
    />
  );
}
