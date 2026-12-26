"use client";

import type { Route } from "next";
import Link from "next/link";
import { startTransition, use, useOptimistic, type ReactNode } from "react";
import { PageContainer, SectionHeader } from "@/components/layout/page-header";
import { useSaveDialog } from "@/components/shell/save-dialog";
import { Arriving } from "@/components/ui/arriving";
import { buttonClasses } from "@/components/ui/button";
import { CardGrid, CardGridSkeleton } from "@/components/ui/card-grid";
import { textTabClasses } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { APP_NAME } from "@/config/name";
import { createQuickNote } from "@/features/library/actions";
import { CollectionTile } from "@/features/library/components/collection-tile";
import { LibraryGrid } from "@/features/library/components/library-grid";
import { ITEM_TYPES, itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { EVERYTHING_PATH, SAVED_PATH } from "@/features/library/paths";
import { defaultListParams, listHref } from "@/features/library/query";
import { deriveTitle, type QuickNoteInput } from "@/features/library/schema";
import { librarySections, type SectionScope } from "@/features/library/sections";
import type { LibraryItem } from "@/features/library/types";
import { useLibraryItems } from "@/features/library/use-library-items";
import { UnderWayRow } from "@/features/media/components/under-way";
import { FIND_KINDS } from "@/features/save/kinds";
import type { FindType } from "@/features/save/types";
import { callSave } from "@/lib/call-action";
import type { HomeData } from "../data";
import { GetStarted } from "./get-started";
import { QuickNote } from "./quick-note";
import { SaveBox } from "./save-box";

/** What Home shows: everything that's neither archived nor in Trash. */
const HOME: SectionScope = { state: "active" };

/** Not too long a way down on a phone, and only full rows of collections. */
const FEWER = "@max-xl:[&>*:nth-child(n+9)]:hidden";
const ONE_ROW = "@2xl:@max-5xl:[&>*:nth-child(4)]:hidden";

/**
 * Home, where it all comes together: keep something new, pick up what was
 * started, see what's been added lately, and what others share. Saving works
 * straight away; the rest streams in.
 */
export function HomeView({ home, community }: { home: Promise<HomeData>; community: ReactNode }) {
  const toast = useToast();
  // Notes on their way to the library, already shown among the saves.
  const [writing, addWriting] = useOptimistic<LibraryItem[], LibraryItem>([], (notes, note) => [
    note,
    ...notes,
  ]);

  const saveNote = (input: QuickNoteInput) =>
    new Promise<boolean>((resolve) => {
      startTransition(async () => {
        addWriting(writtenNote(input));
        const result = await callSave(() => createQuickNote(input));
        toast(
          result.ok
            ? { title: input.mode === "quote" ? "Quote saved" : "Note saved", tone: "success" }
            : { title: "That wasn't saved", description: result.error, tone: "error" },
        );
        resolve(result.ok);
      });
    });

  return (
    <PageContainer>
      <h1 className="sr-only">Home</h1>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,23rem)] lg:gap-10">
        <SaveBox />
        <QuickNote onSave={saveNote} />
      </div>
      <Arriving fallback={<OverviewSkeleton />}>
        <Overview home={home} writing={writing} />
      </Arriving>
      <div className="mt-10 empty:hidden sm:mt-12">{community}</div>
    </PageContainer>
  );
}

/** A note as it will look once it's saved. */
function writtenNote({ mode, text, attribution }: QuickNoteInput): LibraryItem {
  const now = new Date().toISOString();
  return {
    id: `writing:${now}`,
    type: mode,
    title: deriveTitle(text),
    description: text,
    originalUrl: null,
    canonicalUrl: null,
    source: null,
    thumbnailUrl: null,
    metadata: attribution ? { attribution } : {},
    notes: null,
    review: null,
    origin: "written",
    favorite: false,
    status: "saved",
    rating: null,
    completedOn: null,
    archivedAt: null,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    files: [],
    enrichment: { status: "ready", error: null },
    lockedFields: [],
    tags: [],
    collections: [],
    pending: true,
  };
}

function Overview({ home, writing }: { home: Promise<HomeData>; writing: LibraryItem[] }) {
  const { recent, counts, underWay, collections, started } = use(home);
  const { items, handlers } = useLibraryItems(recent, HOME, defaultListParams);
  const saves = [...writing, ...items];
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

  return (
    <div className="mt-8 grid gap-10 sm:mt-10 sm:gap-12">
      {started ? <GetStarted started={started} /> : null}
      {saves.length ? null : <Examples />}

      {underWay.length ? (
        <section aria-labelledby="under-way">
          <SectionHeader id="under-way" title="Pick up where you left off" />
          <UnderWayRow items={underWay} />
        </section>
      ) : null}

      {saves.length ? (
        <section aria-labelledby="recent-saves">
          <SectionHeader
            id="recent-saves"
            title="Recently added"
            href={EVERYTHING_PATH}
            linkLabel={total > saves.length ? `See all ${total}` : "See all"}
          />
          <TypeLinks counts={counts} />
          <LibraryGrid
            items={saves}
            handlers={handlers}
            layout="masonry"
            priorityCount={6}
            className={FEWER}
          />
        </section>
      ) : null}

      {collections.length ? (
        <section aria-labelledby="home-collections">
          <SectionHeader id="home-collections" title="Collections" href="/library/collections" />
          <CardGrid layout="tiles" className={ONE_ROW}>
            {collections.map((collection) => (
              <CollectionTile key={collection.id} collection={collection} />
            ))}
          </CardGrid>
        </section>
      ) : null}
    </div>
  );
}

/** The list of just this type, or everything saved with only this type. */
function typeHref(type: ItemType): Route {
  const section = librarySections.find(
    ({ scope }) =>
      scope?.state === "active" && scope.types?.length === 1 && scope.types[0] === type,
  );
  return section?.href ?? listHref(SAVED_PATH, { ...defaultListParams, type });
}

/** More than fit on a line are left to the library itself. */
const MOST_TYPES = 9;

/** What there's most of, each type leading to its own. */
function TypeLinks({ counts }: { counts: HomeData["counts"] }) {
  const types = ITEM_TYPES.filter((type) => counts[type])
    .sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0))
    .slice(0, MOST_TYPES);
  if (types.length < 2) return null;
  return (
    <ul
      aria-label="By type"
      className="-mx-4 -mt-1.5 mb-3.5 scrollbar-none flex overflow-x-auto px-1.5 sm:-mx-2.5 sm:px-0"
    >
      {types.map((type) => (
        <li key={type}>
          <Link href={typeHref(type)} className={textTabClasses(false)}>
            {itemTypeMeta[type].plural}
            <span className="font-normal text-ink-subtle tabular-nums">{counts[type]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const EXAMPLES: { type: FindType; query: string }[] = [
  { type: "movie", query: "3 Idiots" },
  { type: "tv_show", query: "Breaking Bad" },
  { type: "book", query: "Project Hail Mary" },
  { type: "place", query: "Taj Mahal" },
  { type: "recipe", query: "Butter chicken" },
  { type: "game", query: "Hollow Knight" },
];

/** For an empty library: what searching for something looks like. */
function Examples() {
  const openSave = useSaveDialog();
  return (
    <section aria-labelledby="examples">
      <h2 id="examples" className="text-base">
        What you add will be here
      </h2>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-ink-muted">
        Paste any link, or type a name and {APP_NAME} finds the poster, cover, recipe or address.
        Only you can see what you save. Try one:
      </p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {EXAMPLES.map(({ type, query }) => {
          const Icon = FIND_KINDS[type].icon;
          return (
            <li key={type}>
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => openSave({ find: type, query })}
                className={buttonClasses({ variant: "secondary" })}
              >
                <Icon className="text-ink-subtle" aria-hidden />
                {query}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function OverviewSkeleton() {
  return (
    <div className="mt-8 sm:mt-10">
      <Skeleton className="mb-5 h-5 w-32" />
      <CardGridSkeleton
        layout="masonry"
        count={12}
        label="Loading what you added"
        className={FEWER}
      />
    </div>
  );
}
