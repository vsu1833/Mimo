"use client";

import { Loader2, LocateFixed } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { useCombobox } from "@/components/ui/use-combobox";
import { createSuggester, tidyQuery } from "@/lib/suggester";
import { typedMatch } from "@/lib/text-match";
import { useSuggestions } from "@/lib/use-suggester";
import { cn } from "@/lib/utils";
import type { Coordinates, PlaceGroup } from "../location";
import { searchClosely, suggestPlaces } from "../search/browser";
import { mergePlaces, placeLine } from "../search/query";
import type { FoundPlace } from "../search/types";
import { PlaceMap } from "./place-map";

const MIN_LENGTH = 3;
const SHOWN = 6;
const CLOSER = "Looking more closely…";

/** Every word typed is in its name, or in its name and address. */
const fits = (query: string, place: FoundPlace) =>
  typedMatch(query, place.name, placeLine(place)) >= 2;

/** Quick answers first. When none of them fits, a closer look at more sources. */
const createSearch = () =>
  createSuggester<FoundPlace>({
    keyOf: (place) => place.key,
    minLength: MIN_LENGTH,
    load: async (query, signal, show) => {
      const quick = await suggestPlaces(query, signal);
      if (query.length < 5 || quick.some((place) => fits(query, place))) return quick;
      show(quick, CLOSER);
      // Someone who is still typing doesn't set off the slower search.
      await new Promise((resolve) => setTimeout(resolve, 700));
      if (signal.aborted) return quick;
      const { places } = await searchClosely(query, null, signal, (found) =>
        show(mergePlaces(found.places, quick), CLOSER),
      );
      const all = mergePlaces(places, quick);
      show(all, null);
      return all;
    },
  });

/**
 * Choosing where something is, by its name or address or by tapping the map.
 * Only what's typed here is looked up, in free public map data.
 */
export function SpotPicker({
  spot,
  title,
  group,
  suggestion,
  offer,
  label = "Choose a location",
  onPick,
  className,
}: {
  spot: Coordinates | null;
  /** What's being placed. */
  title: string;
  group: PlaceGroup;
  /** Something to look for, offered while there's no pin. */
  suggestion?: string;
  /** A spot that's known already, offered with a button. */
  offer?: { label: string; spot: Coordinates } | null;
  label?: string;
  onPick: (spot: Coordinates) => void;
  /** The size of the map. */
  className?: string;
}) {
  const [search] = useState(createSearch);
  const state = useSuggestions(search);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  /** Goes up whenever the map should go to the pin. */
  const [goes, setGoes] = useState(0);

  const text = tidyQuery(query);
  const listed = open && text.length >= MIN_LENGTH;
  const items = listed ? state.items.slice(0, SHOWN) : [];
  const waiting = listed && state.status === "loading";

  const find = (value: string) => {
    setQuery(value);
    setOpen(true);
    search.type(value);
  };
  const go = ({ lat, lng }: Coordinates) => {
    onPick({ lat, lng });
    setGoes((value) => value + 1);
    setOpen(false);
  };
  const combobox = useCombobox({
    count: items.length,
    open: listed,
    resetKey: text,
    onChoose: (index) => {
      const place = items[index];
      if (!place) return;
      setQuery([place.name, place.city].filter(Boolean).join(", "));
      go(place);
    },
    onDismiss: () => setOpen(false),
  });

  return (
    <div className="grid gap-2.5">
      <div
        className="relative"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
      >
        <SearchField
          type="text"
          value={query}
          maxLength={120}
          onChange={(event) => find(event.target.value)}
          onClear={() => find("")}
          onFocus={() => setOpen(true)}
          busy={waiting ? <Loader2 className="animate-spin" aria-hidden /> : null}
          placeholder="Search by name or address"
          aria-label="Search by name or address"
          spellCheck={false}
          enterKeyHint="search"
          {...combobox.inputProps}
        />
        {listed && (items.length || state.status !== "idle") ? (
          <div className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-72 overflow-y-auto rounded-card border border-line bg-surface-raised p-1 shadow-3">
            {items.length ? (
              <ul {...combobox.listProps} aria-label="Places found" aria-busy={waiting}>
                {items.map((place, index) => (
                  <li
                    key={place.key}
                    {...combobox.optionProps(index)}
                    className={cn(
                      "cursor-pointer rounded-control px-2.5 py-2",
                      index === combobox.active && "bg-surface-muted",
                    )}
                  >
                    <span className="block truncate text-sm font-medium text-ink">
                      {place.name}
                    </span>
                    <span className="block truncate text-[0.8125rem] text-ink-muted">
                      {[place.category, placeLine(place)].filter(Boolean).join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <p role="status" className="px-2.5 text-[0.8125rem] text-ink-muted">
              {state.status === "failed" ? (
                <span className="block py-2">
                  Search didn&apos;t answer. Try again in a moment, or tap the map.
                </span>
              ) : waiting ? (
                items.length && !state.note ? null : (
                  <span className="block py-2">{state.note ?? "Searching…"}</span>
                )
              ) : state.status === "ready" && !items.length ? (
                <span className="block py-2">
                  Nothing by that name. Adding the town helps, or tap the map.
                </span>
              ) : null}
            </p>
          </div>
        ) : null}
      </div>

      {(offer || (suggestion && !spot)) && !query ? (
        <div className="flex flex-wrap gap-1.5">
          {offer ? (
            <Button variant="secondary" size="sm" onClick={() => go(offer.spot)}>
              <LocateFixed aria-hidden />
              {offer.label}
            </Button>
          ) : null}
          {suggestion && !spot ? (
            <Button
              variant="ghost"
              size="sm"
              className="max-w-full min-w-0 shrink"
              onClick={() => find(suggestion)}
            >
              <span className="truncate">Find “{suggestion}”</span>
            </Button>
          ) : null}
        </div>
      ) : null}

      <PlaceMap
        label={label}
        places={spot ? [{ id: "spot", title, ...spot, group, visited: false }] : []}
        selectedId="spot"
        onPick={onPick}
        keepView
        refit={goes}
        className={cn(
          "aspect-[4/3] w-full overflow-hidden rounded-card border border-line sm:aspect-[16/9]",
          className,
        )}
      />
      <p className="text-[0.8125rem] text-ink-muted" aria-live="polite">
        {spot
          ? "Tap the map to move the pin."
          : "Search for it, or zoom in and tap exactly where it is."}
      </p>
    </div>
  );
}
