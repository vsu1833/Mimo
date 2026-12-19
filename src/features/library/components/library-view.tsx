"use client";

import { ArrowUpDown, LayoutGrid, LayoutPanelTop, ListFilter, Rows3, SearchX } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { useLibrarySession } from "@/components/shell/library-session";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DropdownMenu, type MenuEntry } from "@/components/ui/menu";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ContentGrid } from "@/features/content/components/content-grid";
import { describeItem, kindMeta } from "@/features/content/content-meta";
import type { CardLayout, ContentItem, ContentKind } from "@/features/content/types";
import type { LibrarySectionId } from "@/features/library/sections";
import { pluralize } from "@/lib/format";
import { useLocalPreference } from "@/lib/use-local-preference";

type Sort = "recent" | "oldest" | "title";
const sortLabels: Record<Sort, string> = {
  recent: "Recently saved",
  oldest: "Oldest first",
  title: "Title A–Z",
};
const layouts = ["masonry", "grid", "list"] as const satisfies readonly CardLayout[];

function sortItems(items: ContentItem[], sort: Sort) {
  const sorted = [...items];
  if (sort === "title") return sorted.sort((a, b) => a.title.localeCompare(b.title));
  sorted.sort((a, b) => a.savedAt.localeCompare(b.savedAt));
  return sort === "recent" ? sorted.reverse() : sorted;
}

/**
 * Library toolbar (search, type filter, sort, layout) and results.
 * Syncs with the global Topbar search query while allowing section-scoped filtering.
 */
export function LibraryView({
  items,
  sectionId = "all",
  showTypeFilter = false,
}: {
  items: ContentItem[];
  sectionId?: LibrarySectionId;
  showTypeFilter?: boolean;
}) {
  const urlQuery = useSearchParams().get("q") ?? "";
  const { searchQuery, setSearchQuery, localItems, removeLocalItem } = useLibrarySession();
  const [dismissedUrlQuery, setDismissedUrlQuery] = useState<string | null>(null);
  const effectiveQuery =
    searchQuery !== "" ? searchQuery : dismissedUrlQuery === urlQuery ? "" : urlQuery;

  const [kind, setKind] = useState<ContentKind | "all">("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [layout, setLayout] = useLocalPreference<CardLayout>("library-layout", "masonry", layouts);
  const deferredQuery = useDeferredValue(effectiveQuery.trim().toLowerCase());

  const mergedItems =
    sectionId === "all" || sectionId === "notes" ? [...localItems, ...items] : items;

  const kindsPresent = [...new Set(mergedItems.map((item) => item.kind))];
  const visible = sortItems(
    mergedItems.filter(
      (item) =>
        (kind === "all" || item.kind === kind) &&
        (!deferredQuery ||
          [item.title, ...describeItem(item), item.note ?? ""]
            .join(" ")
            .toLowerCase()
            .includes(deferredQuery)),
    ),
    sort,
  );

  const typeItems: MenuEntry[] = [
    { label: "All types", checked: kind === "all", onSelect: () => setKind("all") },
    { type: "separator" },
    ...kindsPresent.map((k) => ({
      label: kindMeta[k].plural,
      icon: kindMeta[k].icon,
      checked: kind === k,
      onSelect: () => setKind(k),
    })),
  ];

  const sortMenu: MenuEntry[] = (Object.keys(sortLabels) as Sort[]).map((value) => ({
    label: sortLabels[value],
    checked: sort === value,
    onSelect: () => setSort(value),
  }));

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <form
          role="search"
          onSubmit={(event) => event.preventDefault()}
          className="flex-1 sm:max-w-sm"
        >
          <label htmlFor="library-search" className="sr-only">
            Search this section
          </label>
          <SearchField
            id="library-search"
            placeholder="Filter this section"
            value={effectiveQuery}
            onChange={(event) => {
              setDismissedUrlQuery(urlQuery);
              setSearchQuery(event.target.value);
            }}
            onClear={() => {
              setDismissedUrlQuery(urlQuery);
              setSearchQuery("");
            }}
          />
        </form>
        <div className="flex items-center gap-2 sm:ml-auto">
          {showTypeFilter ? (
            <DropdownMenu
              label="Filter by type"
              align="start"
              items={typeItems}
              renderTrigger={(props) => (
                <Button {...props} variant="secondary" size="sm">
                  <ListFilter aria-hidden />
                  {kind === "all" ? "All types" : kindMeta[kind].plural}
                </Button>
              )}
            />
          ) : null}
          <DropdownMenu
            label="Sort"
            items={sortMenu}
            renderTrigger={(props) => (
              <Button {...props} variant="secondary" size="sm">
                <ArrowUpDown aria-hidden />
                <span className="max-sm:sr-only">{sortLabels[sort]}</span>
              </Button>
            )}
          />
          <SegmentedControl
            label="Layout"
            className="ml-auto sm:ml-0"
            value={layout}
            onChange={setLayout}
            options={[
              { value: "masonry", label: "Masonry", icon: LayoutPanelTop, iconOnly: true },
              { value: "grid", label: "Grid", icon: LayoutGrid, iconOnly: true },
              { value: "list", label: "List", icon: Rows3, iconOnly: true },
            ]}
          />
        </div>
      </div>

      <p className="mt-5 mb-4 text-sm text-ink-muted" aria-live="polite">
        {pluralize(visible.length, "save")}
        {deferredQuery ? ` matching “${effectiveQuery.trim()}”` : ""}
      </p>

      {visible.length ? (
        <ContentGrid
          items={visible}
          layout={layout}
          columns="wide"
          priorityCount={4}
          onRemoveLocal={removeLocalItem}
        />
      ) : (
        <EmptyState
          icon={SearchX}
          title="No matching saves"
          description="Try a different search or clear the filters."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setDismissedUrlQuery(urlQuery);
                setSearchQuery("");
                setKind("all");
              }}
            >
              Clear filters
            </Button>
          }
        />
      )}
    </div>
  );
}
