"use client";

import { SearchX, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { useLibrarySession } from "@/components/shell/library-session";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchField } from "@/components/ui/search-field";
import { ContentGrid } from "@/features/content/components/content-grid";
import { describeItem, itemCategoryBadge, itemSourceName } from "@/features/content/content-meta";
import type { ContentItem } from "@/features/content/types";
import {
  homeCategories,
  matchesSource,
  sourceFilterOptions,
  type HomeCategoryId,
  type SourceFilterId,
} from "@/features/home/categories";
import { sampleContent } from "@/fixtures/content";
import { pluralize } from "@/lib/format";
import { CategoryBar } from "./category-bar";
import { QuickNoteCard } from "./quick-note-card";

const homeLibraryItems = sampleContent.filter((item) => !item.archived);

function matchesQuery(item: ContentItem, query: string): boolean {
  const category = itemCategoryBadge(item)?.label ?? "";
  const extra =
    item.kind === "quote"
      ? item.text
      : item.kind === "note"
        ? item.body
        : item.kind === "post"
          ? item.text
          : item.kind === "article"
            ? item.excerpt
            : "";
  const haystack = [
    item.title,
    itemSourceName(item),
    category,
    item.topic ?? "",
    ...describeItem(item),
    item.note ?? "",
    extra,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query);
}

/**
 * Primary visual library home experience:
 * - Compact mobile search input (desktop/tablet uses Topbar search)
 * - Horizontally scrollable 13-chip Category & Sources bar
 * - Dense Pinterest-style masonry wall with Quick Note card at top-left
 */
export function HomeView() {
  const urlQuery = useSearchParams().get("q") ?? "";
  const { searchQuery, setSearchQuery, localItems, removeLocalItem, completeStep } =
    useLibrarySession();
  const [dismissedUrlQuery, setDismissedUrlQuery] = useState<string | null>(null);
  const effectiveQuery =
    searchQuery !== "" ? searchQuery : dismissedUrlQuery === urlQuery ? "" : urlQuery;

  const [category, setCategory] = useState<HomeCategoryId>("all");
  const [sourceFilter, setSourceFilter] = useState<SourceFilterId>("all");
  const deferredQuery = useDeferredValue(effectiveQuery.trim().toLowerCase());

  const handleSelectCategory = (id: HomeCategoryId) => {
    setCategory(id);
    if (id !== "all") completeStep("category-filter");
  };

  const handleSelectSource = (id: SourceFilterId) => {
    setSourceFilter(id);
    if (id !== "all") completeStep("category-filter");
  };

  const allItems = [...localItems, ...homeLibraryItems];
  const activeCategoryObj = homeCategories.find((c) => c.id === category);

  const visibleItems = allItems.filter((item) => {
    if (activeCategoryObj && !activeCategoryObj.matches(item)) return false;
    if (!matchesSource(item, sourceFilter)) return false;
    if (deferredQuery && !matchesQuery(item, deferredQuery)) return false;
    return true;
  });

  const isFiltered = category !== "all" || sourceFilter !== "all" || Boolean(deferredQuery);
  const showQuickNote =
    !deferredQuery &&
    (category === "all" || category === "notes-quotes") &&
    (sourceFilter === "all" || sourceFilter === "note");

  const clearAll = () => {
    setCategory("all");
    setSourceFilter("all");
    setDismissedUrlQuery(urlQuery);
    setSearchQuery("");
  };

  const sourceLabel = sourceFilterOptions.find((o) => o.id === sourceFilter)?.label;

  return (
    <div className="mx-auto w-full max-w-content px-4 pt-3 pb-16 sm:px-6 md:pt-4 lg:px-8">
      {/* Mobile search bar (desktop & tablet search lives in Topbar) */}
      <form role="search" onSubmit={(event) => event.preventDefault()} className="mb-3 md:hidden">
        <label htmlFor="mobile-home-search" className="sr-only">
          Search your saves
        </label>
        <SearchField
          id="mobile-home-search"
          placeholder="Search your saves"
          value={effectiveQuery}
          onChange={(event) => {
            setDismissedUrlQuery(urlQuery);
            setSearchQuery(event.target.value);
          }}
          onClear={() => {
            setDismissedUrlQuery(urlQuery);
            setSearchQuery("");
          }}
          inputClassName="h-10 bg-surface"
        />
      </form>

      {/* Horizontally scrollable category chips */}
      <CategoryBar
        activeCategory={category}
        onSelectCategory={handleSelectCategory}
        activeSource={sourceFilter}
        onSelectSource={handleSelectSource}
      />

      {/* Active filter summary (only shown when filtering or searching) */}
      {isFiltered ? (
        <div
          className="mt-4 flex flex-wrap items-center gap-2 text-xs text-ink-muted"
          aria-live="polite"
        >
          <span>
            Showing{" "}
            <strong className="font-medium text-ink">
              {pluralize(visibleItems.length, "save")}
            </strong>
            {activeCategoryObj ? ` in ${activeCategoryObj.label}` : ""}
            {sourceFilter !== "all" && sourceLabel ? ` from ${sourceLabel}` : ""}
            {deferredQuery ? ` matching “${effectiveQuery.trim()}”` : ""}
          </span>
          <button
            type="button"
            onClick={clearAll}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-0.5 font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-muted"
          >
            <X className="size-3" aria-hidden />
            Clear
          </button>
        </div>
      ) : null}

      {/* Masonry grid */}
      <section className="mt-5" aria-label="Saved library">
        {visibleItems.length > 0 || showQuickNote ? (
          <ContentGrid
            items={visibleItems}
            columns="wide"
            priorityCount={6}
            leadingSlot={showQuickNote ? <QuickNoteCard /> : undefined}
            onRemoveLocal={removeLocalItem}
          />
        ) : (
          <EmptyState
            className="mt-10"
            icon={SearchX}
            title="No matching saves"
            description="Try a different category, source, or search term."
            action={
              <Button variant="secondary" onClick={clearAll}>
                Clear filters
              </Button>
            }
          />
        )}
      </section>
    </div>
  );
}
