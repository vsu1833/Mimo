"use client";

import { ListFilter, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import type { FilterChoices } from "@/features/library/data";
import { SOURCE_PLATFORMS, sourcePlatformLabels } from "@/features/library/platforms";
import {
  MAX_FILTER_TAGS,
  SAVED_WITHIN,
  savedWithinLabels,
  type ArchivedFilter,
  type ListParams,
  type SavedWithin,
} from "@/features/library/query";
import {
  facetLabels,
  getLibrarySection,
  type LibrarySectionId,
  type SectionScope,
} from "@/features/library/sections";
import type { SourcePlatformId } from "@/features/library/platforms";
import { getJson } from "@/lib/own-api";
import { RATING_MAX } from "@/lib/rating";
import { nameHas } from "@/lib/text-match";
import type { FilterLabels } from "./library-view";

type FilterDraft = Pick<
  ListParams,
  | "tags"
  | "collection"
  | "platform"
  | "favorite"
  | "saved"
  | "archived"
  | "genre"
  | "author"
  | "device"
  | "rated"
>;

const NO_FILTERS: FilterDraft = {
  tags: [],
  collection: null,
  platform: null,
  favorite: false,
  saved: null,
  archived: null,
  genre: null,
  author: null,
  device: null,
  rated: null,
};

const archivedLabels: Record<NonNullable<ArchivedFilter>, string> = {
  include: "Archived too",
  only: "Only archived",
};

const ratedLabel = (rating: number) =>
  rating === RATING_MAX ? `${rating}/${RATING_MAX}` : `${rating}/${RATING_MAX} and up`;

/** "Filters", with how many are on, opening the filters. */
export function FiltersButton({
  count,
  ...dialog
}: {
  params: ListParams;
  scope: SectionScope;
  sectionId: LibrarySectionId;
  inCollection: boolean;
  labels: FilterLabels;
  count: number;
  onApply: (next: FilterDraft) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="px-2.5"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <ListFilter aria-hidden />
        <span className="max-sm:sr-only">Filters</span>
        {count ? (
          <span className="flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-ink px-1 text-[0.6875rem] text-canvas tabular-nums">
            <span className="sr-only">on: </span>
            {count}
          </span>
        ) : null}
      </Button>
      {open ? (
        <FiltersDialog
          {...dialog}
          onClose={() => setOpen(false)}
          onApply={(next) => {
            setOpen(false);
            dialog.onApply(next);
          }}
        />
      ) : null}
    </>
  );
}

function FiltersDialog({
  params,
  scope,
  sectionId,
  inCollection,
  labels,
  onClose,
  onApply,
}: {
  params: ListParams;
  scope: SectionScope;
  sectionId: LibrarySectionId;
  inCollection: boolean;
  labels: FilterLabels;
  onClose: () => void;
  onApply: (next: FilterDraft) => void;
}) {
  const [draft, setDraft] = useState<FilterDraft>(params);
  const [choices, setChoices] = useState<FilterChoices | "failed" | null>(null);
  const [tagQuery, setTagQuery] = useState("");
  useEffect(() => {
    let live = true;
    void getJson<FilterChoices>(`/api/library/read/filters?section=${sectionId}`).then(
      (found) => live && setChoices(found),
      () => live && setChoices("failed"),
    );
    return () => {
      live = false;
    };
  }, [sectionId]);

  const set = (patch: Partial<FilterDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const loaded = choices && choices !== "failed" ? choices : null;
  const tracker = inCollection ? null : getLibrarySection(sectionId).tracker;
  const tags = (loaded?.tags ?? labels.tags).filter((tag) => nameHas(tag.name, tagQuery));

  const choose = (
    label: string,
    value: string | null,
    any: string,
    options: { value: string; label: string }[],
    onChange: (value: string | null) => void,
  ) => (
    <Field key={label} label={label}>
      {(field) => (
        <Select
          {...field}
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value || null)}
        >
          <option value="">{any}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title="Filters"
      size="md"
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={() => setDraft(NO_FILTERS)}>
            Reset
          </Button>
          <Button onClick={() => onApply(draft)}>Show results</Button>
        </>
      }
    >
      <div className="grid gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          {(tracker?.facets ?? []).map((facet) => {
            const current = draft[facet];
            const known = loaded?.facets[facet] ?? [];
            const options =
              current && !known.some((o) => o.toLowerCase() === current.toLowerCase())
                ? [current, ...known]
                : known;
            return choose(
              facetLabels[facet],
              // What's stored may differ in case from what's in the address.
              options.find((o) => o.toLowerCase() === current?.toLowerCase()) ?? null,
              "Any",
              options.map((option) => ({ value: option, label: option })),
              (value) => set({ [facet]: value }),
            );
          })}
          {tracker?.sorts.includes("rating")
            ? choose(
                "Your rating",
                draft.rated ? String(draft.rated) : null,
                "Any",
                [10, 9, 8, 7, 6, 5].map((rating) => ({
                  value: String(rating),
                  label: ratedLabel(rating),
                })),
                (value) => set({ rated: value ? Number(value) : null }),
              )
            : null}
          {sectionId === "recent"
            ? null
            : choose(
                "Saved",
                draft.saved ? String(draft.saved) : null,
                "Any time",
                SAVED_WITHIN.map((days) => ({
                  value: String(days),
                  label: savedWithinLabels[days],
                })),
                (value) => set({ saved: value ? (Number(value) as SavedWithin) : null }),
              )}
          {choose(
            "Came from",
            draft.platform,
            "Anywhere",
            SOURCE_PLATFORMS.map((platform) => ({
              value: platform,
              label: sourcePlatformLabels[platform],
            })),
            (value) => set({ platform: value as SourcePlatformId | null }),
          )}
          {inCollection || (loaded && !loaded.collections.length)
            ? null
            : choose(
                "In collection",
                draft.collection,
                "Any or none",
                (loaded?.collections ?? (labels.collection ? [labels.collection] : [])).map(
                  ({ id, name }) => ({ value: id, label: name }),
                ),
                (value) => set({ collection: value }),
              )}
          {scope.state === "active" && !inCollection
            ? choose(
                "Archived",
                draft.archived,
                "Hidden",
                (["include", "only"] as const).map((value) => ({
                  value,
                  label: archivedLabels[value],
                })),
                (value) => set({ archived: value as ArchivedFilter }),
              )
            : null}
        </div>

        {scope.favorite ? null : (
          <label className="flex w-fit items-center gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={draft.favorite}
              onChange={(event) => set({ favorite: event.target.checked })}
              className="size-4 accent-ink"
            />
            Only favorites
          </label>
        )}

        <Tags
          tags={tags}
          total={loaded ? loaded.tags.length : null}
          failed={choices === "failed"}
          chosen={draft.tags}
          query={tagQuery}
          onQuery={setTagQuery}
          onChange={(next) => set({ tags: next })}
        />
      </div>
    </Dialog>
  );
}

function Tags({
  tags,
  total,
  failed,
  chosen,
  query,
  onQuery,
  onChange,
}: {
  tags: { id: string; name: string }[];
  /** How many there are; null while that's not known. */
  total: number | null;
  failed: boolean;
  chosen: string[];
  query: string;
  onQuery: (query: string) => void;
  onChange: (tags: string[]) => void;
}) {
  let body: ReactNode;
  if (failed) {
    body = (
      <p className="text-sm text-danger">Your tags didn&apos;t load. Close this and try again.</p>
    );
  } else if (total === null) {
    body = <p className="text-sm text-ink-muted">Loading your tags…</p>;
  } else if (!total) {
    body = <p className="text-sm text-ink-muted">None yet. Add them on anything you have.</p>;
  } else {
    body = (
      <>
        {total > 12 ? (
          <SearchField
            aria-label="Find a tag"
            placeholder="Find a tag"
            size="sm"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            onClear={() => onQuery("")}
          />
        ) : null}
        <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
          {tags.map((tag) => {
            const active = chosen.includes(tag.id);
            return (
              <Chip
                key={tag.id}
                active={active}
                disabled={!active && chosen.length >= MAX_FILTER_TAGS}
                onClick={() =>
                  onChange(active ? chosen.filter((id) => id !== tag.id) : [...chosen, tag.id])
                }
                className="max-w-full"
              >
                <span className="truncate">{tag.name}</span>
              </Chip>
            );
          })}
        </div>
        {chosen.length > 1 ? (
          <p className="text-[0.8125rem] text-ink-muted">With all of these.</p>
        ) : null}
      </>
    );
  }
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium text-ink">Tags</legend>
      {body}
    </fieldset>
  );
}

/** Everything that narrows the list now, each to be taken off again. */
export function ActiveFilters({
  params,
  labels,
  hideFavorite = false,
  onChange,
  onClearAll,
}: {
  params: ListParams;
  labels: FilterLabels;
  hideFavorite?: boolean;
  onChange: (next: Partial<ListParams>) => void;
  onClearAll: () => void;
}) {
  const query = params.q.trim();
  const chips: { key: string; label: string; off: Partial<ListParams> }[] = [
    ...(query ? [{ key: "q", label: `“${query}”`, off: { q: "" } }] : []),
    ...params.tags.map((id) => ({
      key: `tag:${id}`,
      label: `#${labels.tags.find((tag) => tag.id === id)?.name ?? "Deleted tag"}`,
      off: { tags: params.tags.filter((tag) => tag !== id) },
    })),
    ...(params.collection
      ? [
          {
            key: "collection",
            label: `In ${labels.collection?.name ?? "a deleted collection"}`,
            off: { collection: null },
          },
        ]
      : []),
    ...(["genre", "author", "device"] as const).flatMap((facet) =>
      params[facet] ? [{ key: facet, label: params[facet], off: { [facet]: null } }] : [],
    ),
    ...(params.rated
      ? [{ key: "rated", label: ratedLabel(params.rated), off: { rated: null } }]
      : []),
    ...(params.platform
      ? [
          {
            key: "platform",
            label: `From ${sourcePlatformLabels[params.platform]}`,
            off: { platform: null },
          },
        ]
      : []),
    ...(params.favorite && !hideFavorite
      ? [{ key: "favorite", label: "Favorites", off: { favorite: false } }]
      : []),
    ...(params.saved
      ? [
          {
            key: "saved",
            label: `Saved in the ${savedWithinLabels[params.saved].toLowerCase()}`,
            off: { saved: null },
          },
        ]
      : []),
    ...(params.archived
      ? [{ key: "archived", label: archivedLabels[params.archived], off: { archived: null } }]
      : []),
  ];
  if (!chips.length) return null;

  return (
    <div
      role="group"
      aria-label="Filters that are on"
      className="mt-3 flex flex-wrap items-center gap-1.5"
    >
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={() => onChange(chip.off)}
          aria-label={`Remove filter: ${chip.label}`}
          className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-surface-muted pr-2 pl-3 text-[0.8125rem] text-ink transition-colors hover:bg-surface-sunken pointer-coarse:h-8"
        >
          <span className="truncate">{chip.label}</span>
          <X className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
        </button>
      ))}
      {chips.length > 1 ? (
        <button
          type="button"
          onClick={onClearAll}
          className="ml-1 text-[0.8125rem] text-ink-muted underline-offset-4 hover:text-ink hover:underline"
        >
          Clear all
        </button>
      ) : null}
    </div>
  );
}
