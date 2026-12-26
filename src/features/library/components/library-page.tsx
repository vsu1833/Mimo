import { cookies } from "next/headers";
import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { buttonClasses } from "@/components/ui/button";
import { CardGrid, CardGridSkeleton } from "@/components/ui/card-grid";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getCollectionName,
  getTypeCounts,
  listCollections,
  listItems,
  listTags,
} from "@/features/library/data";
import { LAYOUT_KEY, toLayoutChoice } from "@/features/library/layouts";
import { parseListParams, type ListParams } from "@/features/library/query";
import { getLibrarySection, type LibrarySectionId } from "@/features/library/sections";
import { naturalWallFor } from "@/features/library/wall";
import { RestrictionNotice } from "@/features/safety/components/restriction-notice";
import { pluralize } from "@/lib/format";
import { keepForViewer } from "@/lib/server/viewer-cache";
import { CollectionTile } from "./collection-tile";
import { LibrarySectionNav } from "./library-section-nav";
import { LibraryView, type FilterLabels } from "./library-view";
import { ListHeader } from "./list-header";
import { NewCollectionButton } from "./new-collection-button";
import { TagsManager } from "./tags-manager";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Collections aren't one of a row of lists: they're a place of their own. */
const hasRow = (id: LibrarySectionId) => id !== "collections";

/** What every list of someone's things looks like. What's in it streams in. */
export function LibraryPage({
  sectionId,
  searchParams,
}: {
  sectionId: LibrarySectionId;
  searchParams: SearchParams;
}) {
  return (
    <PageContainer>
      {hasRow(sectionId) ? <LibrarySectionNav space={getLibrarySection(sectionId).space} /> : null}
      {sectionId === "collections" ? (
        <Arriving fallback={<CollectionsSkeleton />}>
          <Collections />
        </Arriving>
      ) : sectionId === "tags" ? (
        <Arriving fallback={<TagsSkeleton />}>
          <Tags />
        </Arriving>
      ) : (
        <Arriving fallback={<SavesSkeleton sectionId={sectionId} />}>
          <Saves sectionId={sectionId} searchParams={searchParams} />
        </Arriving>
      )}
    </PageContainer>
  );
}

async function Saves({
  sectionId,
  searchParams,
}: {
  sectionId: LibrarySectionId;
  searchParams: SearchParams;
}) {
  const params = parseListParams(await searchParams);
  const [saves, layout] = await Promise.all([readSaves(sectionId, params), chosenLayout()]);
  return <LibraryView sectionId={sectionId} params={params} initialLayout={layout} {...saves} />;
}

async function readSaves(sectionId: LibrarySectionId, params: ListParams) {
  "use cache: private";
  keepForViewer();
  const section = getLibrarySection(sectionId);
  const [page, typeCounts, labels] = await Promise.all([
    listItems(section.scope!, params),
    // For the menu that leads from one list to those beside it.
    getTypeCounts(section.typeFilter ?? (section.space === "saved" ? "captured" : "active")),
    filterLabels(params),
  ]);
  return { page, typeCounts, labels };
}

/** The layout this browser was left in, for the list to arrive looking that way. */
export async function chosenLayout() {
  return toLayoutChoice((await cookies()).get(LAYOUT_KEY)?.value);
}

/** Names for the tag and collection ids in the URL, for the filter chips. */
export async function filterLabels(params: ListParams): Promise<FilterLabels> {
  const [tags, name] = await Promise.all([
    params.tags.length ? listTags() : [],
    params.collection ? getCollectionName(params.collection) : null,
  ]);
  return {
    tags: tags.filter((tag) => params.tags.includes(tag.id)).map(({ id, name }) => ({ id, name })),
    collection: params.collection && name ? { id: params.collection, name } : null,
  };
}

function SavesSkeleton({ sectionId }: { sectionId: LibrarySectionId }) {
  const section = getLibrarySection(sectionId);
  const types = section.scope?.types ?? [];
  return (
    <>
      <ListHeader
        title={section.label}
        description={section.description}
        count={<Skeleton className="inline-block h-3.5 w-14" />}
      />
      {section.tracker ? <Skeleton className="mt-2 h-8 w-72 max-w-full" /> : null}
      <CardGridSkeleton
        label={`Loading ${section.label.toLowerCase()}`}
        layout={naturalWallFor(types)}
        className="mt-5"
      />
    </>
  );
}

async function Collections() {
  const { icon, label, description, empty } = getLibrarySection("collections");
  const collections = await readCollections();
  const create = <NewCollectionButton className={buttonClasses({ variant: "secondary" })} />;

  if (!collections.length) {
    return (
      <>
        <ListHeader title={label} named />
        <EmptyState
          icon={icon}
          title={empty.title}
          description={empty.description}
          action={<NewCollectionButton className={buttonClasses()} />}
        />
      </>
    );
  }
  return (
    <>
      <ListHeader
        title={label}
        named
        description={description}
        count={pluralize(collections.length, "collection")}
      >
        <span className="mr-2">{create}</span>
      </ListHeader>
      <Suspense fallback={null}>
        <RestrictionNotice type="collection" />
      </Suspense>
      <CardGrid layout="tiles" heading="Your collections" className="mt-5">
        {collections.map((collection, index) => (
          <CollectionTile key={collection.id} collection={collection} priority={index < 4} />
        ))}
      </CardGrid>
    </>
  );
}

async function readCollections() {
  "use cache: private";
  keepForViewer();
  return listCollections();
}

function CollectionsSkeleton() {
  const { label, description } = getLibrarySection("collections");
  return (
    <>
      <ListHeader
        title={label}
        named
        description={description}
        count={<Skeleton className="inline-block h-3.5 w-20" />}
      />
      <CardGridSkeleton label="Loading collections" layout="tiles" count={4} className="mt-5" />
    </>
  );
}

async function Tags() {
  return <TagsManager tags={await readTags()} />;
}

async function readTags() {
  "use cache: private";
  keepForViewer();
  return listTags();
}

function TagsSkeleton() {
  const { label, description } = getLibrarySection("tags");
  return (
    <div role="status" aria-label="Loading tags">
      <ListHeader title={label} description={description} />
      <Skeleton className="mt-5 h-64 w-full rounded-card" />
    </div>
  );
}
