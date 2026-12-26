import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { BackLink, PageBar } from "@/components/layout/page-header";
import { StoryIntro } from "@/features/guides/components/story-intro";
import { pluralize } from "@/lib/format";
import { mapCategoryMeta } from "../categories";
import { mapsHref } from "../filters";
import { mapStops } from "../stops";
import { mapImage, type PublicMap } from "../types";
import { MapExplorer } from "./map-explorer";

/**
 * A map's page: what it is and its places on one side, and the map itself on
 * the other from the start. Also the editor's preview (`linked={false}`), so
 * the two can't drift.
 */
export function MapView({
  map,
  actions,
  menu,
  linked = true,
  viewer = null,
}: {
  map: Omit<PublicMap, "id" | "slug" | "count" | "pinned" | "saves"> & { saves?: number };
  /** Under who made it: saving and sharing. */
  actions?: ReactNode;
  /** At the top: editing it for its owner, reporting and blocking for others. */
  menu?: ReactNode;
  linked?: boolean;
  viewer?: string | null;
}) {
  const groups = mapStops(map);
  const { label } = mapCategoryMeta[map.category];
  const intro = (
    <StoryIntro
      story={map}
      line={
        <>
          {map.destination ? `${map.destination} · ` : null}
          {linked ? (
            <Link
              href={mapsHref({ category: map.category }) as Route}
              className="underline-offset-4 transition-colors hover:text-ink hover:underline"
            >
              {label}
            </Link>
          ) : (
            label
          )}
        </>
      }
      facts={map.saves ? pluralize(map.saves, "save") : null}
      thumbnail={mapImage(map)?.src}
      actions={actions}
      linked={linked}
    />
  );

  return (
    <article>
      {linked ? (
        <PageBar back={<BackLink href="/maps">Community Maps</BackLink>}>{menu}</PageBar>
      ) : null}
      <div className={linked ? "mt-3 sm:mt-4" : undefined}>
        {groups.length ? (
          <MapExplorer
            intro={intro}
            groups={groups}
            title={map.title}
            credit={map.entries.some(
              (entry) => entry.recommendation.author.username !== map.author.username,
            )}
            linked={linked}
            viewer={viewer}
          />
        ) : (
          <>
            {intro}
            <p className="mt-8 border-t border-line pt-6 text-sm text-ink-muted">
              No place on this map is available right now.
            </p>
          </>
        )}
      </div>
    </article>
  );
}
