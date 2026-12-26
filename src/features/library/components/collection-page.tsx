import { Folder, Wand2 } from "lucide-react";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, PageBar, PageContainer, SectionHeader } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { CoverArt } from "@/components/ui/cover-art";
import { CardGrid, CardGridSkeleton } from "@/components/ui/card-grid";
import { Day } from "@/components/ui/day";
import { ShareButton } from "@/components/ui/share-button";
import { Skeleton } from "@/components/ui/skeleton";
import { readAudience } from "@/features/guides/data";
import { guidePath } from "@/features/guides/types";
import { getCollection, listItems, listTags } from "@/features/library/data";
import { collectionDefaultSort, collectionScope, describeRules } from "@/features/library/organize";
import { parseListParams, type ListParams } from "@/features/library/query";
import { naturalWallFor } from "@/features/library/wall";
import { RecommendationCard } from "@/features/publishing/components/recommendation-card";
import { recommendationPath, type PublicRecommendation } from "@/features/publishing/types";
import { RestrictionNotice } from "@/features/safety/components/restriction-notice";
import { readOwnRestrictions } from "@/features/safety/reads";
import { keepForViewer } from "@/lib/server/viewer-cache";
import { CollectionMenu } from "./collection-tile";
import { chosenLayout, filterLabels } from "./library-page";
import { LibraryView } from "./library-view";
import { SeenByOthers, VisibilityControl } from "./visibility-control";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const back = <BackLink href="/library/collections">Collections</BackLink>;

/** The cover beside the name, small enough on a phone to leave room for the saves. */
const columns =
  "mt-3 grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-4 sm:mt-4 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-7";

/** One collection: what it is and who can see it, then what's in it. */
export function CollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  return (
    <PageContainer>
      <Arriving fallback={<CollectionSkeleton />}>
        <CollectionContent params={params} searchParams={searchParams} />
      </Arriving>
    </PageContainer>
  );
}

async function CollectionContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const { id } = await params;
  const [found, layout] = await Promise.all([
    UUID.test(id) ? readCollection(id.toLowerCase(), await searchParams) : null,
    chosenLayout(),
    // For the notice above it, which would otherwise ask after all of this.
    readOwnRestrictions(),
  ]);
  // Someone else's collection looks exactly like a missing one.
  if (!found) notFound();
  const { collection, audience, list, page, labels, rules } = found;
  const isPublic = collection.visibility === "public";

  return (
    <>
      <PageBar back={back}>
        {isPublic ? (
          <ShareButton quiet path={guidePath(collection.slug)} title={collection.name} />
        ) : null}
        <CollectionMenu collection={collection} afterDelete="/library/collections" />
      </PageBar>
      <Suspense fallback={null}>
        <RestrictionNotice type="collection" id={collection.id} />
      </Suspense>
      <header className={columns}>
        <CoverArt
          cover={collection.cover}
          images={collection.images}
          icon={collection.kind === "smart" ? Wand2 : Folder}
          priority
          sizes="(min-width: 640px) 208px, 104px"
        />
        <div className="min-w-0">
          <h1 className="text-display-md text-balance break-words sm:text-display-lg">
            {collection.name}
          </h1>
          {collection.description ? (
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed whitespace-pre-line text-ink-muted max-sm:line-clamp-3 sm:text-[0.9375rem]">
              {collection.description}
            </p>
          ) : null}
          {rules ? (
            <p className="mt-2 flex max-w-full items-start gap-1.5 text-sm text-ink">
              <Wand2 className="mt-0.5 size-3.5 shrink-0 text-ink-subtle" aria-hidden />
              <span>Fills itself with {rules.join(", ")}.</span>
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <VisibilityControl collection={collection} />
            {isPublic ? (
              <SeenByOthers collection={collection} seen={audience.seen.length} />
            ) : (
              <p className="text-[0.8125rem] text-ink-muted">
                Updated <Day at={collection.updatedAt} />
              </p>
            )}
          </div>
        </div>
      </header>

      <section
        className="mt-7 border-t border-line pt-4"
        aria-label={`What's in ${collection.name}`}
      >
        <LibraryView
          sectionId="collections"
          params={list}
          page={page}
          typeCounts={null}
          labels={labels}
          initialLayout={layout}
          collection={{
            id: collection.id,
            name: collection.name,
            kind: collection.kind,
            seen: isPublic ? audience.seen : null,
            hasPosts: audience.posts.length > 0,
          }}
        />
      </section>
      <FromCommunity posts={audience.posts} />
    </>
  );
}

/** Posts that were put in it from Community. Its owner's own library doesn't hold them. */
function FromCommunity({ posts }: { posts: PublicRecommendation[] }) {
  if (!posts.length) return null;
  const wall = naturalWallFor(posts.map((post) => post.type));
  return (
    <section aria-labelledby="from-community" className="mt-12 border-t border-line pt-6">
      <SectionHeader id="from-community" title="From Community" />
      <CardGrid layout={wall}>
        {posts.map((post) => (
          <RecommendationCard
            key={post.id}
            recommendation={post}
            href={recommendationPath(post.id)}
            showAuthor
            wall={wall}
          />
        ))}
      </CardGrid>
    </section>
  );
}

async function readCollection(id: string, query: Awaited<SearchParams>) {
  "use cache: private";
  const [collection, audience] = await Promise.all([getCollection(id), readAudience(id)]);
  // Posts by others are theirs to change.
  keepForViewer(audience.posts.length ? "others" : "own");
  if (!collection) return null;
  const list: ListParams = {
    ...parseListParams(query, collectionDefaultSort(collection.kind)),
    collection: null,
  };
  const { rules } = collection;
  const [page, labels, tags] = await Promise.all([
    listItems(
      collectionScope(collection.kind),
      list,
      collection.kind === "smart" ? { rules: rules ?? {} } : { collectionId: id },
    ),
    filterLabels(list),
    rules?.tags ? listTags() : [],
  ]);
  return {
    collection,
    audience,
    list,
    page,
    labels,
    rules: rules ? describeRules(rules, new Map(tags.map((tag) => [tag.id, tag.name]))) : null,
  };
}

function CollectionSkeleton() {
  return (
    <>
      <PageBar back={back} />
      <div className={columns}>
        <Skeleton className="aspect-[4/3] w-full rounded-card" />
        <div>
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="mt-3 h-4 w-1/2" />
        </div>
      </div>
      <div className="mt-7 border-t border-line pt-4">
        <Skeleton className="mb-5 h-8 w-40" />
        <CardGridSkeleton layout="masonry" count={8} label="Loading collection" />
      </div>
    </>
  );
}
