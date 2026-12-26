"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { CardGrid } from "@/components/ui/card-grid";
import { useToast } from "@/components/ui/toast";
import { unreachable } from "@/lib/call-action";
import { cn } from "@/lib/utils";
import { loadMaps, loadProfileMaps } from "../actions";
import type { MapPage } from "../data";
import type { MapFilters, MapSort } from "../filters";
import { MapCard } from "./map-card";

/** Which maps the list goes on with: a filtered list, or one person's. */
export type MapListSource =
  { kind: "discover"; sort: MapSort; filters: MapFilters } | { kind: "profile"; username: string };

/** Public maps as a grid, with "Load more". */
export function MapList({ initial, source }: { initial: MapPage; source: MapListSource }) {
  const toast = useToast();
  const [page, setPage] = useState(initial);
  const [loading, startLoading] = useTransition();

  // Fresh server data (other filters, a refresh) starts over.
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    setPage(initial);
  }

  const more = () =>
    startLoading(async () => {
      const offset = page.nextOffset;
      const result = await (
        source.kind === "profile"
          ? loadProfileMaps({ username: source.username, offset })
          : loadMaps({ sort: source.sort, filters: source.filters, offset, asOf: page.asOf })
      ).catch(unreachable);
      if (!result.ok) {
        toast({ title: "Couldn't load more maps", description: result.error, tone: "error" });
        return;
      }
      setPage((current) => {
        const seen = new Set(current.maps.map((map) => map.id));
        return {
          ...current,
          maps: [...current.maps, ...result.maps.filter((map) => !seen.has(map.id))],
          hasMore: result.hasMore,
          nextOffset: result.nextOffset,
        };
      });
    });

  return (
    <div className="grid gap-8">
      <CardGrid
        layout="tiles"
        list
        className={cn("transition-opacity duration-200", loading && "opacity-60")}
        aria-label="Maps"
        aria-busy={loading}
      >
        {page.maps.map((map) => (
          <li key={map.id} className="min-w-0">
            <MapCard map={map} showAuthor={source.kind !== "profile"} />
          </li>
        ))}
      </CardGrid>
      {page.hasMore ? (
        <div className="flex justify-center">
          <Button variant="secondary" disabled={loading} onClick={more}>
            {loading ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
