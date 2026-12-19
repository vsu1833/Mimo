import { Suspense } from "react";
import { PageContainer, PageHeader, SectionHeader } from "@/components/layout/page-header";
import { Rail } from "@/components/layout/rail";
import { SaveButton } from "@/components/shell/save-button";
import { EmptyState } from "@/components/ui/empty-state";
import { ContentGridSkeleton } from "@/components/ui/skeleton";
import { getLibrarySection, type LibrarySectionId } from "@/features/library/sections";
import { CollectionCard } from "@/features/social/components/collection-card";
import { sampleContent } from "@/fixtures/content";
import { getCollectionImages, sampleCollections, sampleViewer } from "@/fixtures/social";
import { pluralize } from "@/lib/format";
import { LibrarySectionNav } from "./library-section-nav";
import { LibraryView } from "./library-view";
import { NewCollectionTile } from "./new-collection-tile";

const myCollections = sampleCollections.filter((c) => c.ownerId === sampleViewer.id);

/** Shared layout for every Library section route. */
export function LibraryPage({ sectionId }: { sectionId: LibrarySectionId }) {
  const section = getLibrarySection(sectionId);
  const items = section.filter ? sampleContent.filter(section.filter) : [];
  const count = section.id === "collections" ? myCollections.length : items.length;

  return (
    <PageContainer>
      <PageHeader
        eyebrow="My Library"
        title={section.label}
        description={section.description}
        actions={<SaveButton />}
      />
      {section.id === "collections" ? (
        <p className="mt-3 text-sm text-ink-subtle">{pluralize(count, "collection")}</p>
      ) : null}

      <div className="mt-5">
        <LibrarySectionNav />
      </div>

      {section.id === "all" ? <LibraryOverview /> : null}

      <section className="mt-8" aria-label={section.label}>
        {section.id === "collections" ? (
          <div className="grid gap-x-5 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
            {myCollections.map((collection, index) => (
              <CollectionCard
                key={collection.id}
                collection={collection}
                images={getCollectionImages(collection)}
                preload={index === 0}
                size="lg"
              />
            ))}
            <NewCollectionTile />
          </div>
        ) : items.length ? (
          <Suspense fallback={<ContentGridSkeleton />}>
            <LibraryView
              items={items}
              sectionId={section.id}
              showTypeFilter={
                section.id === "all" || section.id === "favorites" || section.id === "archive"
              }
            />
          </Suspense>
        ) : (
          <EmptyState
            icon={section.icon}
            title={section.empty.title}
            description={section.empty.description}
            action={<SaveButton variant="secondary" />}
          />
        )}
      </section>
    </PageContainer>
  );
}

/** All Saves extras: the collection shelf above the masonry wall. */
function LibraryOverview() {
  return (
    <>
      <section className="mt-7" aria-labelledby="collections-heading">
        <SectionHeader id="collections-heading" title="Collections" href="/library/collections" />
        <Rail label="Your collections">
          {myCollections.map((collection, index) => (
            <CollectionCard
              key={collection.id}
              collection={collection}
              images={getCollectionImages(collection)}
              preload={index === 0}
              className="w-64 sm:w-72"
            />
          ))}
        </Rail>
      </section>

      <h2 className="mt-9 font-display text-display-sm">All saves</h2>
    </>
  );
}
