"use client";

import { Info, List, Map as MapIcon, SearchX } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { PlaceItem } from "@/features/content/types";
import { MapCanvas } from "@/features/places/components/map-canvas";
import { PlacePreviewCard } from "@/features/places/components/place-preview-card";
import { sampleContent } from "@/fixtures/content";
import { cn } from "@/lib/utils";

const places = sampleContent.filter((item): item is PlaceItem => item.kind === "place");

const filters = [
  { value: "all", label: "All places" },
  { value: "visited", label: "Visited" },
  { value: "want-to-go", label: "Want to go" },
] as const;

type Filter = (typeof filters)[number]["value"];

export function MapView() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | undefined>(places[0]?.id);
  const [mobileView, setMobileView] = useState<"map" | "list">("map");
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());

  const visible = places.filter(
    (place) =>
      (filter === "all" || place.status === filter) &&
      (!deferredQuery ||
        `${place.title} ${place.category} ${place.neighborhood}`
          .toLowerCase()
          .includes(deferredQuery)),
  );
  const selected = visible.find((place) => place.id === selectedId);

  return (
    <div className="flex flex-col md:h-[calc(100dvh-var(--spacing-topbar))] lg:grid lg:grid-cols-[minmax(22rem,27rem)_1fr]">
      {/* List panel */}
      <div className="flex min-h-0 flex-col border-line lg:border-r">
        <div className="grid gap-4 px-5 pt-6 pb-4 sm:px-8 lg:px-6">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="mb-1 text-xs font-medium tracking-[0.18em] text-ink-subtle uppercase">
                Lisbon
              </p>
              <h1 className="font-display text-display-md leading-none">Map</h1>
            </div>
            <SegmentedControl
              label="View"
              className="lg:hidden"
              value={mobileView}
              onChange={setMobileView}
              options={[
                { value: "map", label: "Map", icon: MapIcon },
                { value: "list", label: "List", icon: List },
              ]}
            />
          </div>
          <form role="search" onSubmit={(event) => event.preventDefault()}>
            <label htmlFor="map-search" className="sr-only">
              Search places
            </label>
            <SearchField
              id="map-search"
              placeholder="Search places"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onClear={() => setQuery("")}
            />
          </form>
          <div
            role="group"
            aria-label="Filter places"
            className="scrollbar-none flex gap-2 overflow-x-auto"
          >
            {filters.map((option) => (
              <Chip
                key={option.value}
                active={filter === option.value}
                onClick={() => setFilter(option.value)}
              >
                {option.label}
              </Chip>
            ))}
          </div>
        </div>

        <ul
          aria-label="Places"
          className={cn(
            "min-h-0 flex-1 overflow-y-auto px-3 pb-6 sm:px-6 lg:block lg:px-3",
            mobileView === "list" ? "block" : "hidden",
          )}
        >
          {visible.map((place) => (
            <li key={place.id}>
              <button
                type="button"
                onClick={() => setSelectedId(place.id)}
                aria-current={place.id === selectedId ? "true" : undefined}
                className={cn(
                  "w-full rounded-card p-3 text-left transition-colors",
                  place.id === selectedId ? "bg-surface shadow-1" : "hover:bg-surface/60",
                )}
              >
                <PlacePreviewCard place={place} />
              </button>
            </li>
          ))}
          {visible.length === 0 ? (
            <li className="px-3">
              <EmptyState
                icon={SearchX}
                title="No places found"
                description="Try another search or filter."
                className="py-10"
              />
            </li>
          ) : null}
        </ul>
      </div>

      {/* Map panel */}
      <div
        className={cn(
          "relative mx-5 mb-6 h-[62dvh] overflow-hidden rounded-panel border border-line sm:mx-8 md:h-auto md:flex-1 lg:mx-0 lg:mb-0 lg:h-full lg:rounded-none lg:border-0",
          mobileView === "map" ? "block" : "hidden lg:block",
        )}
      >
        <MapCanvas
          places={visible}
          selectedId={selected?.id}
          onSelect={setSelectedId}
          className="absolute inset-0"
        />
        <Badge
          tone="outline"
          className="absolute top-4 left-4 border-line-strong bg-surface-raised/90 backdrop-blur-md"
        >
          <Info aria-hidden />
          Map preview · no map provider connected
        </Badge>
        {selected ? (
          <div className="absolute inset-x-4 bottom-4 z-10 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[26rem]">
            <PlacePreviewCard place={selected} variant="floating" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
