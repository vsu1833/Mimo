"use client";

import {
  ChevronDown,
  FolderPlus,
  Heart,
  LayoutGrid,
  LayoutPanelTop,
  Map as MapIcon,
  Rows3,
  Search,
  SearchX,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { startTransition, useCallback, useOptimistic, useState, useTransition } from "react";
import { useListSearch } from "@/components/shell/list-search";
import { useSaveDialog } from "@/components/shell/save-dialog";
import { Button, buttonClasses } from "@/components/ui/button";
import { textTabClasses } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { DropdownMenu, type MenuEntry } from "@/components/ui/menu";
import { ScrollRow } from "@/components/ui/scroll-row";
import { useToast } from "@/components/ui/toast";
import { emptyTrash } from "@/features/library/actions";
import type { ItemPage } from "@/features/library/data";
import { ITEM_TYPES, itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { collectionScope, type CollectionKind } from "@/features/library/organize";
import { EVERYTHING_PATH } from "@/features/library/paths";
import {
  SORTS,
  activeFilterCount,
  defaultListParams,
  isFiltered,
  listHref,
  sortLabels,
  type ListParams,
  type Sort,
} from "@/features/library/query";
import { getLibrarySection, type LibrarySectionId } from "@/features/library/sections";
import { wallFor } from "@/features/library/wall";
import {
  LAYOUT_CHOICES,
  LAYOUT_KEY,
  layoutFor,
  type LayoutChoice,
  type LibraryLayout,
} from "@/features/library/layouts";
import type { ItemTag } from "@/features/library/types";
import { useLibraryItems } from "@/features/library/use-library-items";
import { FIND_KINDS } from "@/features/save/kinds";
import type { FindType } from "@/features/save/types";
import { callAction } from "@/lib/call-action";
import { pluralize } from "@/lib/format";
import { useLocalPreference } from "@/lib/use-local-preference";
import { useReadyAhead } from "@/lib/use-ready-ahead";
import { cn } from "@/lib/utils";
import { AddSavesDialog } from "./add-saves-dialog";
import { ActiveFilters, FiltersButton } from "./library-filters";
import { LibraryGrid } from "./library-grid";
import { MoreMenu, TypeMenu } from "./library-menus";
import { ListHeader } from "./list-header";

const layoutChoices = [
  { value: "grid", label: "Grid", icon: LayoutGrid },
  { value: "masonry", label: "Masonry", icon: LayoutPanelTop },
  { value: "list", label: "List", icon: Rows3 },
] as const satisfies { value: LibraryLayout; label: string; icon: unknown }[];

/** A collection page's list (instead of a Library section). */
export interface ViewCollection {
  id: string;
  name: string;
  kind: CollectionKind;
  /** What others see of it, while it's public. */
  seen: string[] | null;
  /** There are posts from Community in it, shown elsewhere on its page. */
  hasPosts: boolean;
}

/** Names for the ids in the URL's filters, for the filter chips. */
export interface FilterLabels {
  tags: ItemTag[];
  collection: { id: string; name: string } | null;
}

/**
 * One section of the library, or one collection: its saves, with filters,
 * sorting and layout. All of that is in the address, so the server renders
 * exactly the right saves and a reload keeps them; the controls answer at
 * once while the new list is on its way. The search box at the top of the
 * app searches this list.
 */
export function LibraryView({
  sectionId,
  params,
  page,
  typeCounts,
  labels = { tags: [], collection: null },
  initialLayout,
  collection,
}: {
  sectionId: LibrarySectionId;
  params: ListParams;
  page: ItemPage;
  typeCounts: Partial<Record<ItemType, number>> | null;
  labels?: FilterLabels;
  /** What the browser says it was left in (see `chosenLayout`). */
  initialLayout: LayoutChoice;
  collection?: ViewCollection;
}) {
  const section = getLibrarySection(sectionId);
  const scope = collection ? collectionScope(collection.kind) : section.scope!;
  const defaultSort: Sort = collection?.kind === "manual" ? "manual" : "recent";
  const [adding, setAdding] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const openSave = useSaveDialog();
  const [isPending, startNavigation] = useTransition();
  const [shown, setShown] = useOptimistic(params);
  const [choice, setLayout] = useLocalPreference<LayoutChoice>(
    LAYOUT_KEY,
    initialLayout,
    LAYOUT_CHOICES,
  );
  const { items, delta, handlers } = useLibraryItems(page.items, scope, params);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const moreRef = useReadyAhead<HTMLDivElement>(
    page.hasMore ? listHref(pathname, { ...params, page: params.page + 1 }, defaultSort) : null,
  );

  function navigate(next: Partial<ListParams>) {
    const merged = { ...params, page: 1, ...next };
    startNavigation(() => {
      setShown(merged);
      router.replace(listHref(pathname, merged, defaultSort), { scroll: false });
    });
  }

  const applySearch = useCallback(
    (q: string) =>
      startNavigation(() =>
        router.replace(listHref(pathname, { ...params, q, page: 1 }, defaultSort), {
          scroll: false,
        }),
      ),
    [params, pathname, router, defaultSort],
  );
  useListSearch(params.q, applySearch);

  const noun = (!collection && section.noun) || "item";
  const total = Math.max(page.total + delta, 0);
  const filtered = isFiltered(params);
  const query = params.q.trim();
  const tracker = collection ? null : (section.tracker ?? null);
  // Places, films, shows, books, games and recipes can be found by their name.
  const only = !collection && scope.types?.length === 1 ? scope.types[0] : null;
  const findType = only && only in FIND_KINDS ? (only as FindType) : null;
  // A collection can be of one kind: a wall of films is one of posters.
  const wall = wallFor(collection ? items.map(({ type }) => type) : (scope.types ?? []));
  const layout = layoutFor(choice, wall);

  const typeEntries = ITEM_TYPES.filter(
    (type) => (collection && !typeCounts) || typeCounts?.[type] || shown.type === type,
  );
  const typeMenu: MenuEntry[] = [
    { label: "All types", checked: !shown.type, onSelect: () => navigate({ type: null }) },
    { type: "separator" },
    ...typeEntries.map((type) => ({
      label: itemTypeMeta[type].plural,
      icon: itemTypeMeta[type].icon,
      hint: typeCounts?.[type] ? String(typeCounts[type]) : undefined,
      checked: shown.type === type,
      onSelect: () => navigate({ type }),
    })),
  ];
  const sorts = SORTS.filter((value) =>
    value === "manual"
      ? collection?.kind === "manual"
      : value === "rating" || value === "year"
        ? Boolean(tracker?.sorts.includes(value))
        : true,
  );
  const viewMenu: MenuEntry[] = [
    { type: "label", label: "Sort by" },
    ...sorts.map((value) => ({
      label: sortLabels[value],
      checked: shown.sort === value,
      onSelect: () => navigate({ sort: value }),
    })),
    { type: "separator" },
    { type: "label", label: "Show as" },
    ...layoutChoices.map(({ value, label, icon }) => ({
      label,
      icon,
      checked: layout === value,
      onSelect: () => setLayout(value),
    })),
  ];

  const runEmptyTrash = () =>
    startTransition(async () => {
      const result = await callAction(() => emptyTrash());
      toast(
        result.ok
          ? { title: "Trash emptied", tone: "success" }
          : { title: "That didn't work", description: result.error, tone: "error" },
      );
    });

  // Everything back to how the list opens, except its order.
  const clearAll = () => navigate({ ...defaultListParams, sort: params.sort });

  const addSaves =
    collection?.kind === "manual" ? (
      <AddSavesDialog open={adding} collection={collection} onClose={() => setAdding(false)} />
    ) : null;

  // The ways from here to the lists beside it.
  const elsewhere = collection ? null : (
    <>
      {section.id === "places" ? (
        <Link
          href="/map"
          className={buttonClasses({ variant: "ghost", size: "sm", className: "px-2.5" })}
        >
          <MapIcon aria-hidden />
          Map
        </Link>
      ) : null}
      {section.space === "everything" ? null : (
        <TypeMenu section={section} params={shown} counts={typeCounts ?? {}} />
      )}
    </>
  );
  const more = collection || scope.types ? null : <MoreMenu />;

  // A list with nothing in it at all: explain what belongs here.
  const empty = total === 0 && !filtered;
  if (empty && !collection) {
    return (
      <>
        <ListHeader title={section.label}>
          {elsewhere}
          {more}
        </ListHeader>
        <EmptyState
          icon={section.icon}
          title={section.empty.title}
          description={section.empty.description}
          action={
            scope.state !== "active" ? null : findType ? (
              <Button onClick={() => openSave({ find: findType })}>
                <Search aria-hidden />
                Find a {FIND_KINDS[findType].noun}
              </Button>
            ) : section.id === "notes" ? (
              <Button onClick={() => openSave({ add: "note" })}>Write a note</Button>
            ) : section.id === "favorites" || section.id === "recent" ? null : (
              <Button onClick={openSave}>Save something</Button>
            )
          }
        />
      </>
    );
  }

  // The Add saves dialog stays mounted in the same place when the first save
  // turns the empty state into the grid.
  return (
    <>
      {empty && collection ? (
        <EmptyState
          icon={section.icon}
          title={
            collection.kind === "smart"
              ? "Nothing matches yet"
              : collection.hasPosts
                ? "Nothing of your own in here yet"
                : "Nothing in here yet"
          }
          description={
            collection.kind === "smart"
              ? "Whatever matches its rules appears here by itself. Try editing the rules."
              : "Add what belongs together, or use “Add to collection” on anything you have."
          }
          action={
            collection.kind === "manual" ? (
              <Button onClick={() => setAdding(true)}>
                <FolderPlus aria-hidden />
                Add items
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          <ListHeader
            title={collection ? undefined : section.label}
            description={section.scope ? section.description : undefined}
            count={pluralize(total, noun)}
          >
            {collection?.kind === "manual" ? (
              <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
                <FolderPlus aria-hidden />
                <span className="max-sm:sr-only">Add items</span>
              </Button>
            ) : null}
            {elsewhere}
            {section.id === "saved" ? (
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={shown.favorite}
                aria-label="Favorites"
                onClick={() => navigate({ favorite: !shown.favorite })}
                className="px-2.5 aria-pressed:text-ink"
              >
                <Heart className={cn(shown.favorite && "fill-accent text-accent")} aria-hidden />
                <span className="max-sm:hidden">Favorites</span>
              </Button>
            ) : null}
            {collection || section.space === "everything" ? (
              <DropdownMenu
                label="Filter by type"
                items={typeMenu}
                renderTrigger={(props) => (
                  <Button {...props} variant="ghost" size="sm" className="px-2.5">
                    {shown.type ? itemTypeMeta[shown.type].plural : "All types"}
                    <ChevronDown aria-hidden />
                  </Button>
                )}
              />
            ) : null}
            <FiltersButton
              params={shown}
              scope={scope}
              sectionId={sectionId}
              inCollection={Boolean(collection)}
              labels={labels}
              count={activeFilterCount(shown)}
              onApply={navigate}
            />
            <DropdownMenu
              label="Sort and layout"
              items={viewMenu}
              renderTrigger={(props) => (
                <Button {...props} variant="ghost" size="sm" className="px-2.5">
                  <SlidersHorizontal className="sm:hidden" aria-hidden />
                  <span className="max-sm:sr-only">{sortLabels[shown.sort]}</span>
                  <ChevronDown className="max-sm:hidden" aria-hidden />
                </Button>
              )}
            />
            {section.id === "trash" && total > 0 ? (
              <Button variant="ghost" size="sm" onClick={() => setConfirmEmpty(true)}>
                <Trash2 aria-hidden />
                <span className="max-sm:sr-only">Empty trash</span>
              </Button>
            ) : null}
            {more}
          </ListHeader>

          {tracker ? (
            <ScrollRow
              role="group"
              aria-label="Filter by status"
              className="-mx-4 mt-2 items-center px-1.5 sm:-mx-2.5 sm:px-0"
            >
              {[{ value: null, label: "All" }, ...tracker.statuses].map(({ value, label }) => {
                const active = value
                  ? shown.progress === value
                  : !shown.progress && !shown.favorite;
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      navigate(
                        value
                          ? { progress: active ? null : value }
                          : { progress: null, favorite: false },
                      )
                    }
                    className={textTabClasses(active)}
                  >
                    {label}
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={shown.favorite}
                onClick={() => navigate({ favorite: !shown.favorite })}
                className={textTabClasses(shown.favorite)}
              >
                <Heart className={cn("size-3.5!", shown.favorite && "fill-accent text-accent")} />
                Favorites
              </button>
            </ScrollRow>
          ) : null}

          <ActiveFilters
            params={shown}
            labels={labels}
            // The heart above says that one already.
            hideFavorite={Boolean(tracker) || section.id === "saved"}
            onChange={navigate}
            onClearAll={clearAll}
          />

          <div
            aria-busy={isPending}
            className={cn("mt-5 transition-opacity duration-150", isPending && "opacity-60")}
          >
            {items.length ? null : (
              <EmptyState
                icon={SearchX}
                title={query ? `Nothing here matches “${query}”` : "Nothing matches"}
                description={
                  !query
                    ? "Try fewer filters."
                    : section.id === "all"
                      ? "Find it to add it, or try another word."
                      : "Look through everything you have, or find it to add it."
                }
                action={
                  <>
                    {query && findType ? (
                      <Button onClick={() => openSave({ find: findType, query })}>
                        Find “{query.slice(0, 40)}” to add
                      </Button>
                    ) : query && section.id === "all" ? (
                      <Button onClick={() => openSave({ find: "all", query })}>
                        Find “{query.slice(0, 40)}” to add
                      </Button>
                    ) : null}
                    {query && (collection || section.id !== "all") ? (
                      <Button
                        variant="secondary"
                        onClick={() =>
                          router.push(listHref(EVERYTHING_PATH, { ...defaultListParams, q: query }))
                        }
                      >
                        Search everything
                      </Button>
                    ) : null}
                    <Button variant="secondary" onClick={clearAll}>
                      {query ? "Clear search" : "Clear filters"}
                    </Button>
                  </>
                }
              />
            )}
            {items.length ? <h2 className="sr-only">{section.label}</h2> : null}
            <LibraryGrid
              items={items}
              handlers={handlers}
              layout={layout}
              wall={wall}
              priorityCount={6}
              seen={collection?.seen}
              collection={
                collection?.kind === "manual"
                  ? {
                      id: collection.id,
                      name: collection.name,
                      reorderable: params.sort === "manual" && !filtered,
                    }
                  : undefined
              }
            />
          </div>

          {page.hasMore ? (
            <div ref={moreRef} className="mt-10 flex flex-col items-center gap-2">
              <Button
                variant="secondary"
                disabled={isPending}
                onClick={() => navigate({ page: params.page + 1 })}
              >
                {isPending ? "Loading…" : "Show more"}
              </Button>
              <p className="text-[0.8125rem] text-ink-muted tabular-nums">
                {items.length} of {total}
              </p>
            </div>
          ) : null}

          <ConfirmDialog
            open={confirmEmpty}
            onClose={() => setConfirmEmpty(false)}
            onConfirm={runEmptyTrash}
            title="Empty trash?"
            description={`${pluralize(total, "item")} will be permanently deleted. This can't be undone.`}
            confirmLabel="Delete forever"
            tone="danger"
          />
        </>
      )}
      {addSaves}
    </>
  );
}
