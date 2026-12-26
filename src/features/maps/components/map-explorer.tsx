"use client";

import {
  ArrowLeft,
  ArrowRight,
  List,
  LocateFixed,
  Map as MapGlyph,
  MapPinOff,
  X,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button, buttonClasses, IconButton } from "@/components/ui/button";
import { Chip, ChipCount } from "@/components/ui/chip";
import { Photo } from "@/components/ui/photo";
import { ScrollRow } from "@/components/ui/scroll-row";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { OnMapCard, PlaceMap } from "@/features/places/components/place-map";
import { placeGroup } from "@/features/places/location";
import { LocationSharingButton } from "@/features/publishing/components/location-sharing";
import { recommendationByline } from "@/features/publishing/public-details";
import { recommendationPath } from "@/features/publishing/types";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MapStop, StopGroup } from "../stops";

function category(stop: MapStop) {
  const value = stop.recommendation.details.place_category;
  return typeof value === "string" ? value : null;
}

/** "Café · Panaji": only what the recommendation itself says publicly. */
function about(stop: MapStop) {
  return [category(stop), recommendationByline("place", stop.recommendation.details)]
    .filter(Boolean)
    .join(" · ");
}

function NumberDisc({ stop, active }: { stop: MapStop; active?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums transition-colors",
        active
          ? "bg-ink text-canvas"
          : stop.location
            ? "bg-accent-strong text-canvas"
            : "border border-dashed border-line-strong text-ink-muted",
      )}
    >
      {stop.number}
    </span>
  );
}

function Picture({ stop, className }: { stop: MapStop; className?: string }) {
  const { cover } = stop.recommendation;
  return cover ? (
    <span
      className={cn(
        "relative block shrink-0 overflow-hidden rounded-control bg-surface-muted",
        className,
      )}
    >
      <Photo src={cover.src} fill sizes="6rem" className="object-cover" />
    </span>
  ) : null;
}

/** Who recommended the place, when that isn't always the map's author. */
function Credit({ stop, linked }: { stop: MapStop; linked: boolean }) {
  const { author } = stop.recommendation;
  return (
    <span className="text-[0.8125rem] text-ink-muted">
      Shared by{" "}
      {linked ? (
        <Link
          href={`/u/${author.username}` as Route}
          className="relative z-10 underline-offset-4 transition-colors hover:text-ink hover:underline"
        >
          {author.displayName}
        </Link>
      ) : (
        author.displayName
      )}
    </span>
  );
}

/**
 * The places of a map: a numbered list next to the map itself, the same
 * numbers on both. Places whose owner doesn't share a location are in the
 * list only, and say so. The order is the author's, not a route.
 */
export function MapExplorer({
  intro,
  groups,
  title,
  credit = true,
  linked = true,
  viewer = null,
}: {
  /** What the map is, above its list. */
  intro?: ReactNode;
  groups: StopGroup[];
  title: string;
  /** Say who recommended each place. */
  credit?: boolean;
  /** False in the editor's preview, where links would lose changes. */
  linked?: boolean;
  /** The viewer's username, to offer them sharing for their own places. */
  viewer?: string | null;
}) {
  const all = groups.flatMap((group) => group.stops);
  const located = all.filter((stop) => stop.location).length;
  const anyPinned = located > 0;
  const [view, setView] = useState<"map" | "list">("map");
  const [groupId, setGroupId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** Places sharing one spot, to choose from. */
  const [together, setTogether] = useState<string[]>([]);
  const [refit, setRefit] = useState(0);

  const named = groups.filter((group) => group.section);
  const chosenGroup = named.find((group) => group.section!.id === groupId);
  const shown = chosenGroup ? [chosenGroup] : groups;
  const stops = shown.flatMap((group) => group.stops);
  const pinned = stops.filter((stop) => stop.location);
  const unpinned = stops.length - pinned.length;
  const selected = pinned.find((stop) => stop.id === selectedId) ?? null;
  const index = selected ? pinned.indexOf(selected) : -1;
  const choices = pinned.filter((stop) => together.includes(stop.id));

  const select = (id: string | null) => {
    setSelectedId(id);
    setTogether([]);
  };
  const chooseGroup = (id: string | null) => {
    setGroupId(id);
    select(null);
  };

  const list = (
    <div className="grid gap-8">
      {shown.map(({ section, stops: groupStops }) => (
        <section
          key={section?.id ?? "lead"}
          aria-labelledby={section ? `group-${section.id}` : undefined}
          aria-label={section ? undefined : "Places"}
          className="min-w-0"
        >
          {section ? (
            <header className="mb-2">
              <h3
                id={`group-${section.id}`}
                className="text-[0.9375rem] font-semibold break-words text-ink"
              >
                {section.title}
              </h3>
              {section.description ? (
                <p className="mt-0.5 text-sm leading-relaxed break-words whitespace-pre-line text-ink-muted">
                  {section.description}
                </p>
              ) : null}
            </header>
          ) : null}
          <ol
            className={cn("grid", anyPinned ? "-mx-3 gap-0.5" : "gap-x-10 gap-y-6 md:grid-cols-2")}
          >
            {groupStops.map((stop) => {
              const active = stop.id === selected?.id;
              const rec = stop.recommendation;
              const details = about(stop);
              return (
                <li
                  key={stop.id}
                  value={stop.number}
                  className={cn(
                    "relative flex min-w-0 items-start gap-3 transition-colors",
                    anyPinned && "rounded-card p-3",
                    active ? "bg-surface-muted" : stop.location && "hover:bg-surface-muted/60",
                  )}
                >
                  {stop.location ? (
                    // The whole row, except for the links in it.
                    <button
                      type="button"
                      aria-label={`Show ${rec.title} on the map`}
                      aria-pressed={active}
                      onClick={() => {
                        select(stop.id);
                        setView("map");
                      }}
                      className="rounded-full outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ink"
                    >
                      <NumberDisc stop={stop} active={active} />
                    </button>
                  ) : (
                    <NumberDisc stop={stop} />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="pt-0.5 text-[0.9375rem] leading-snug font-medium break-words text-ink">
                      {linked ? (
                        <Link
                          href={recommendationPath(rec.id)}
                          className="relative z-10 underline-offset-4 hover:underline"
                        >
                          {rec.title}
                        </Link>
                      ) : (
                        rec.title
                      )}
                    </p>
                    {details ? (
                      <p className="mt-0.5 text-[0.8125rem] break-words text-ink-muted">
                        {details}
                      </p>
                    ) : null}
                    {stop.note ? (
                      <p className="mt-1.5 text-sm leading-relaxed text-pretty break-words whitespace-pre-line text-ink">
                        {stop.note}
                      </p>
                    ) : null}
                    {credit ? (
                      <p className="mt-1.5">
                        <Credit stop={stop} linked={linked} />
                      </p>
                    ) : null}
                    {stop.location ? (
                      <span
                        aria-hidden
                        className="mt-2 inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-ink lg:hidden"
                      >
                        <LocateFixed className="size-3.5" />
                        Show on map
                      </span>
                    ) : (
                      <div className="mt-1.5 grid justify-items-start gap-2">
                        <p className="inline-flex items-center gap-1.5 text-[0.8125rem] text-ink-muted">
                          <MapPinOff className="size-3.5 shrink-0" aria-hidden />
                          Location not shared
                        </p>
                        {linked && viewer === rec.author.username ? (
                          <LocationSharingButton publicationId={rec.id} shared={false} />
                        ) : null}
                      </div>
                    )}
                  </div>
                  <Picture stop={stop} className="size-16 sm:size-20" />
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );

  return (
    <div
      className={cn(
        anyPinned &&
          "lg:grid lg:grid-cols-[minmax(20rem,25rem)_minmax(0,1fr)] lg:items-start lg:gap-10",
      )}
    >
      <div className="min-w-0">
        {intro}

        <div className={cn(Boolean(intro) && "mt-7 border-t border-line pt-5")}>
          <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 className="text-base">
              {anyPinned && located < all.length
                ? `${pluralize(all.length, "place")}, ${located} on the map`
                : pluralize(all.length, "place")}
            </h2>
            {anyPinned ? (
              <SegmentedControl
                label="View"
                className="lg:hidden"
                value={view}
                onChange={setView}
                options={[
                  { value: "map", label: "Map", icon: MapGlyph },
                  { value: "list", label: "List", icon: List },
                ]}
              />
            ) : null}
          </div>
          {named.length > 1 || groups.length > 1 ? (
            <ScrollRow
              role="group"
              aria-label="Show a group"
              className="-mx-4 mt-3 gap-2 px-4 sm:mx-0 sm:flex-wrap sm:px-0"
            >
              <Chip active={!chosenGroup} onClick={() => chooseGroup(null)}>
                All
              </Chip>
              {named.map((group) => (
                <Chip
                  key={group.section!.id}
                  active={group === chosenGroup}
                  className="max-w-64"
                  onClick={() => chooseGroup(group.section!.id)}
                >
                  <span className="truncate">{group.section!.title}</span>
                  <ChipCount>{group.stops.length}</ChipCount>
                </Chip>
              ))}
            </ScrollRow>
          ) : null}
          {anyPinned ? null : (
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
              The people who recommended these places haven&apos;t shared where they are, so there
              are no pins. Each place still has its own page.
            </p>
          )}
          <div
            className={cn(
              // Rows bring space of their own; the name of a group doesn't.
              !anyPinned ? "mt-6" : shown[0]?.section ? "mt-5" : "mt-3 lg:mt-2",
              anyPinned && view === "map" && "max-lg:hidden",
            )}
          >
            {list}
          </div>
        </div>
      </div>

      {anyPinned ? (
        <div
          className={cn(
            "max-lg:mt-3 lg:sticky lg:top-[calc(var(--bar,var(--spacing-topbar))+1rem)]",
            view === "list" && "max-lg:hidden",
          )}
        >
          <div className="relative h-[65dvh] min-h-[22rem] overflow-hidden rounded-card border border-line lg:h-[calc(100dvh-10rem)]">
            <PlaceMap
              embedded
              label={`Map of ${title}`}
              places={pinned.map((stop) => ({
                id: stop.id,
                title: stop.recommendation.title,
                ...stop.location!,
                group: placeGroup(category(stop)),
                visited: false,
                number: stop.number,
              }))}
              selectedId={selected?.id}
              onSelect={select}
              onSelectMany={(ids) => {
                setSelectedId(null);
                setTogether(ids);
              }}
              refit={refit}
              className="absolute inset-0"
            />
            {pinned.length > 1 ? (
              <Button
                variant="secondary"
                size="sm"
                className="absolute top-3 left-3 z-10 bg-surface-raised shadow-1"
                onClick={() => {
                  select(null);
                  setRefit((value) => value + 1);
                }}
              >
                Show all {pinned.length}
              </Button>
            ) : pinned.length ? null : (
              <p className="absolute inset-x-3 top-3 z-10 rounded-card border border-line bg-surface-raised px-4 py-3 text-sm text-ink-muted shadow-2">
                Nothing in this group has a shared location. The places are in the list.
              </p>
            )}

            {selected ? (
              <OnMapCard label={`${selected.number}. ${selected.recommendation.title}`}>
                <div className="flex gap-3">
                  <Picture stop={selected} className="size-20" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <p className="line-clamp-2 min-w-0 flex-1 text-[0.9375rem] leading-snug font-semibold break-words text-ink">
                        {selected.number}. {selected.recommendation.title}
                      </p>
                      <IconButton
                        label="Close"
                        size="sm"
                        className="-mt-1.5 -mr-1.5"
                        onClick={() => select(null)}
                      >
                        <X aria-hidden />
                      </IconButton>
                    </div>
                    {about(selected) ? (
                      <p className="mt-0.5 truncate text-[0.8125rem] text-ink-muted">
                        {about(selected)}
                      </p>
                    ) : null}
                    {credit ? (
                      <p className="mt-0.5 truncate">
                        <Credit stop={selected} linked={linked} />
                      </p>
                    ) : null}
                  </div>
                </div>
                {selected.note ? (
                  <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed break-words text-ink">
                    {selected.note}
                  </p>
                ) : null}
                {linked || pinned.length > 1 ? (
                  <div className="mt-3 flex items-center gap-1">
                    {linked ? (
                      <Link
                        href={recommendationPath(selected.recommendation.id)}
                        className={buttonClasses({ size: "sm" })}
                      >
                        Open
                        <span className="sr-only">: {selected.recommendation.title}</span>
                      </Link>
                    ) : null}
                    {pinned.length > 1 ? (
                      <span className="ml-auto flex">
                        <IconButton
                          label="Previous place"
                          size="sm"
                          disabled={index === 0}
                          onClick={() => select(pinned[index - 1].id)}
                        >
                          <ArrowLeft aria-hidden />
                        </IconButton>
                        <IconButton
                          label="Next place"
                          size="sm"
                          disabled={index === pinned.length - 1}
                          onClick={() => select(pinned[index + 1].id)}
                        >
                          <ArrowRight aria-hidden />
                        </IconButton>
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </OnMapCard>
            ) : choices.length ? (
              <OnMapCard label="Places at this spot">
                <div className="flex items-center justify-between gap-2 pl-1">
                  <p className="text-sm font-medium text-ink">
                    {pluralize(choices.length, "place")} at this spot
                  </p>
                  <IconButton label="Close" size="sm" onClick={() => setTogether([])}>
                    <X aria-hidden />
                  </IconButton>
                </div>
                <ul className="mt-1 grid max-h-56 gap-0.5 overflow-y-auto">
                  {choices.map((stop) => (
                    <li key={stop.id}>
                      <button
                        type="button"
                        aria-label={`${stop.number}. ${stop.recommendation.title}`}
                        onClick={() => select(stop.id)}
                        className="flex w-full items-center gap-3 rounded-control p-2 text-left text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                      >
                        <NumberDisc stop={stop} />
                        <span className="min-w-0 truncate">{stop.recommendation.title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </OnMapCard>
            ) : null}
          </div>
          {unpinned ? (
            <p className="mt-2 text-[0.8125rem] text-ink-muted">
              {pluralize(unpinned, "place")} in the list {unpinned === 1 ? "isn't" : "aren't"}{" "}
              pinned: the location isn&apos;t shared.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
