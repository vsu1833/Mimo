"use client";

import {
  ChevronDown,
  Heart,
  List,
  Map as MapIcon,
  MapPin,
  MapPinOff,
  Navigation,
  Plus,
  SearchX,
  X,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { BackLink } from "@/components/layout/page-header";
import { SaveButton } from "@/components/shell/save-button";
import { useSaveDialog } from "@/components/shell/save-dialog";
import { Button, buttonClasses, IconButton } from "@/components/ui/button";
import { textTabClasses } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { DropdownMenu } from "@/components/ui/menu";
import { Photo } from "@/components/ui/photo";
import { Rating } from "@/components/ui/rating";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { OnMapCard, PlaceMap } from "@/features/places/components/place-map";
import { PLACE_GROUPS, type PlaceGroup } from "@/features/places/location";
import type { MapEntry } from "@/features/places/map-entries";
import { pluralize } from "@/lib/format";
import { fold } from "@/lib/text-match";
import { cn } from "@/lib/utils";

const STATUS = [
  { value: "all", label: "All" },
  { value: "want", label: "Want to visit" },
  { value: "visited", label: "Visited" },
  { value: "favorites", label: "Favorites" },
] as const;

type Status = (typeof STATUS)[number]["value"];

/** The personal map: the signed-in person's own saved places, and nobody else's. */
export function MapView({ places }: { places: MapEntry[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [group, setGroup] = useState<PlaceGroup | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<"map" | "list">("map");
  const openSave = useSaveDialog();
  const search = useDeferredValue(fold(query.trim()));

  const any = places.length > 0;
  const groups = PLACE_GROUPS.filter((option) =>
    places.some((place) => place.group === option.value),
  );
  const visible = places.filter(
    (place) =>
      (status === "all" ||
        (status === "visited" && place.visited) ||
        (status === "want" && !place.visited) ||
        (status === "favorites" && place.favorite)) &&
      (!group || place.group === group) &&
      (!search || search.split(/\s+/).every((word) => place.searchText.includes(word))),
  );
  const pinned = visible.filter((place) => place.coords);
  const unpinned = visible.length - pinned.length;
  const selected = visible.find((place) => place.id === selectedId) ?? null;
  const filtered = Boolean(search || status !== "all" || group);

  const clear = () => {
    setQuery("");
    setStatus("all");
    setGroup(null);
  };
  const choose = (id: string) => {
    setSelectedId(id);
    setView("map");
  };

  /** Shows the new place, even if a filter would have hidden it. */
  const addPlace = () =>
    openSave({ find: "place" }, ({ type, id }) => {
      if (type !== "place") return;
      clear();
      choose(id);
    });

  return (
    <div
      className={cn(
        "flex flex-col lg:grid lg:h-[calc(100dvh-var(--spacing-topbar))] lg:grid-cols-[minmax(21rem,25rem)_1fr]",
        // Smaller screens show one at a time: a map filling the screen, or a list that scrolls.
        any &&
          view === "map" &&
          "min-h-96 max-md:h-[calc(100dvh-3.5rem-var(--spacing-bottomnav)-env(safe-area-inset-bottom))] md:max-lg:h-[calc(100dvh-var(--spacing-topbar))]",
      )}
    >
      <div className="flex min-h-0 flex-col border-line lg:border-r">
        <div className="grid shrink-0 gap-3 px-4 pt-5 pb-3 sm:px-6 md:pt-4 lg:pl-8">
          <div className="-mb-2 max-md:hidden">
            <BackLink href="/library/places">Places</BackLink>
          </div>
          <div className="flex min-h-9 items-center justify-between gap-3">
            <h1 className="text-display-md">Map</h1>
            {any ? (
              <div className="flex items-center gap-1.5">
                <Button variant="ghost" size="sm" onClick={addPlace}>
                  <Plus aria-hidden />
                  Add place
                </Button>
                <SegmentedControl
                  label="View"
                  className="lg:hidden"
                  value={view}
                  onChange={setView}
                  options={[
                    { value: "map", label: "Map", icon: MapIcon, iconOnly: true },
                    { value: "list", label: "List", icon: List, iconOnly: true },
                  ]}
                />
              </div>
            ) : null}
          </div>
          {any ? (
            <>
              <form
                role="search"
                aria-label="Your map"
                onSubmit={(event) => event.preventDefault()}
              >
                <label htmlFor="map-search" className="sr-only">
                  Search your places
                </label>
                <SearchField
                  id="map-search"
                  placeholder="Search your places"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onClear={() => setQuery("")}
                />
              </form>
              <div
                role="group"
                aria-label="Filter by status"
                className="-mx-2.5 scrollbar-none flex items-center overflow-x-auto"
              >
                {STATUS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={status === option.value}
                    aria-label={option.label}
                    title={option.value === "favorites" ? option.label : undefined}
                    onClick={() => setStatus(option.value)}
                    className={textTabClasses(status === option.value)}
                  >
                    {option.value === "favorites" ? (
                      <Heart
                        className={cn(status === "favorites" && "fill-accent text-accent")}
                        aria-hidden
                      />
                    ) : (
                      option.label
                    )}
                  </button>
                ))}
                {groups.length > 1 ? (
                  <span className="ml-auto shrink-0">
                    <DropdownMenu
                      label="Kind of place"
                      items={[
                        {
                          label: "All kinds",
                          checked: !group,
                          onSelect: () => setGroup(null),
                        },
                        ...groups.map((option) => ({
                          label: option.label,
                          checked: group === option.value,
                          onSelect: () => setGroup(option.value),
                        })),
                      ]}
                      renderTrigger={(props) => (
                        <Button {...props} variant="ghost" size="sm" className="px-2.5">
                          {groups.find((option) => option.value === group)?.label ?? "All kinds"}
                          <ChevronDown aria-hidden />
                        </Button>
                      )}
                    />
                  </span>
                ) : null}
              </div>
            </>
          ) : null}
        </div>

        <div
          className={cn(
            "min-h-0 flex-1 px-2 pb-6 sm:px-4 lg:block lg:overflow-y-auto lg:pr-3 lg:pl-6",
            view === "map" && any && "hidden",
          )}
        >
          {!any ? (
            <EmptyState
              icon={MapPin}
              title="No places yet"
              description="Save restaurants, cafés, hotels and spots you want to visit, and find them again on your private map."
              action={
                <>
                  <Button variant="primary" onClick={addPlace}>
                    <Plus aria-hidden />
                    Add a place
                  </Button>
                  <SaveButton label="Save a link" variant="secondary" />
                </>
              }
              className="py-10"
            />
          ) : visible.length ? (
            <>
              <p className="px-2 pb-1.5 text-[0.8125rem] text-ink-muted" aria-live="polite">
                {pluralize(visible.length, "place")}
                {unpinned ? `, ${unpinned} not on the map` : ""}
              </p>
              <ul aria-label="Places" className="grid gap-0.5">
                {visible.map((place) => (
                  <li key={place.id}>
                    <button
                      type="button"
                      onClick={() => choose(place.id)}
                      aria-current={place.id === selected?.id ? "true" : undefined}
                      className={cn(
                        "w-full rounded-control p-2 text-left transition-colors",
                        place.id === selected?.id
                          ? "bg-surface-muted"
                          : "hover:bg-surface-muted/60",
                      )}
                    >
                      <PlaceSummary place={place} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EmptyState
              icon={SearchX}
              title="No places match"
              action={
                <Button variant="secondary" size="sm" onClick={clear}>
                  Show all places
                </Button>
              }
              className="py-10"
            />
          )}
        </div>
      </div>

      <div
        className={cn(
          "relative min-h-0 flex-1 overflow-hidden border-line max-lg:border-t",
          (!any || view === "list") && "hidden lg:block",
        )}
      >
        <PlaceMap
          places={pinned.map((place) => ({
            id: place.id,
            title: place.title,
            lat: place.coords!.lat,
            lng: place.coords!.lng,
            group: place.group,
            visited: place.visited,
          }))}
          selectedId={selected?.id}
          onSelect={setSelectedId}
          className="absolute inset-0"
        />
        {any && !pinned.length && !selected ? (
          <div className="pointer-events-none absolute inset-x-4 top-4 flex justify-center">
            <p className="pointer-events-auto flex max-w-md items-start gap-2 rounded-card border border-line bg-surface-raised px-4 py-3 text-sm text-ink-muted shadow-2">
              <MapPinOff className="mt-0.5 size-4 shrink-0" aria-hidden />
              {!visible.length
                ? "No places match your search or filters."
                : filtered
                  ? "None of these places is on the map."
                  : "None of your places is on the map yet. Open one and choose “Put it on the map”."}
            </p>
          </div>
        ) : null}
        {selected ? (
          <OnMapCard label={selected.title}>
            <PlaceSummary
              place={selected}
              large
              end={
                <IconButton
                  label="Close"
                  size="sm"
                  className="-mt-1.5 -mr-1.5"
                  onClick={() => setSelectedId(null)}
                >
                  <X aria-hidden />
                </IconButton>
              }
            />
            {selected.coords ? null : (
              <p className="mt-2.5 text-[0.8125rem] text-ink-muted">
                Not on the map yet. Open it to add its location.
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <Link
                href={`/library/places/${selected.id}` as Route}
                className={buttonClasses({ size: "sm" })}
              >
                Open
              </Link>
              {selected.directions ? (
                <a
                  href={selected.directions}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClasses({ variant: "secondary", size: "sm" })}
                >
                  <Navigation aria-hidden />
                  Directions
                </a>
              ) : null}
            </div>
          </OnMapCard>
        ) : null}
      </div>
    </div>
  );
}

function PlaceSummary({
  place,
  large = false,
  end,
}: {
  place: MapEntry;
  large?: boolean;
  /** What stands in the corner. */
  end?: React.ReactNode;
}) {
  return (
    <span className="flex gap-3">
      <span
        className={cn(
          "relative flex shrink-0 items-center justify-center overflow-hidden rounded-control bg-surface-muted text-ink-subtle",
          large ? "size-20" : "size-14",
        )}
      >
        <Photo
          src={place.image}
          fill
          sizes="80px"
          className="object-cover"
          instead={<MapPin className="size-5" aria-hidden />}
        />
      </span>
      <span className="min-w-0 flex-1 self-center">
        <span className="flex items-start gap-2">
          <span
            className={cn(
              "min-w-0 flex-1 text-[0.9375rem] leading-snug font-medium text-ink",
              large ? "line-clamp-2 break-words" : "truncate",
            )}
          >
            {place.title}
          </span>
          {end}
        </span>
        <span className="mt-0.5 block truncate text-[0.8125rem] text-ink-muted">
          {[place.category, place.location].filter(Boolean).join(" · ") || "No details yet"}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 before:size-1.5 before:rounded-full",
              place.visited ? "before:bg-sage" : "before:bg-accent",
            )}
          >
            {place.visited ? "Visited" : "Want to visit"}
          </span>
          {place.rating ? <Rating value={place.rating} /> : null}
          {place.coords || large ? null : <span className="text-ink-subtle">Not on the map</span>}
        </span>
      </span>
    </span>
  );
}
