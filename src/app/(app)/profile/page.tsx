import type { Metadata } from "next";
import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-header";
import { Tabs } from "@/components/ui/tabs";
import { ContentGrid } from "@/features/content/components/content-grid";
import { requireViewer } from "@/features/profile/data";
import { ProfileHeader, ProfileHeaderSkeleton } from "@/features/profile/components/profile-header";
import { CollectionCard } from "@/features/social/components/collection-card";
import { TasteBoard, type TasteBoardTile } from "@/features/social/components/taste-board";
import { getSampleItem, getSampleItems } from "@/fixtures/content";
import {
  getCollectionImages,
  sampleCollections,
  sampleRecommendationIds,
  sampleTasteBoard,
  sampleViewer,
} from "@/fixtures/social";
import { ProfileActions } from "./profile-actions";

export const metadata: Metadata = { title: "Profile" };

// Sample content for the tabs below, until the library backend exists.
const sampleCollectionsForTabs = sampleCollections.filter(
  (c) => c.ownerId === sampleViewer.id && c.visibility === "public",
);
const recommendations = getSampleItems(sampleRecommendationIds);
const tasteTiles = sampleTasteBoard.flatMap((entry): TasteBoardTile[] => {
  const item = getSampleItem(entry.itemId);
  return item ? [{ label: entry.label, item }] : [];
});

export default function ProfilePage() {
  return (
    <PageContainer className="pt-4 md:pt-6">
      <Suspense fallback={<ProfileHeaderSkeleton />}>
        <OwnProfileHeader />
      </Suspense>

      <p className="mt-10 flex items-center gap-2 text-xs text-ink-subtle">
        <span className="size-1.5 rounded-full bg-accent" aria-hidden />
        Taste Board, Collections and Recommendations show sample content until your library is
        connected.
      </p>

      <Tabs
        className="mt-3"
        label="Profile sections"
        items={[
          {
            value: "taste",
            label: "Taste Board",
            content: <TasteBoard tiles={tasteTiles} />,
          },
          {
            value: "collections",
            label: "Collections",
            count: sampleCollectionsForTabs.length,
            content: (
              <div className="grid gap-x-5 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
                {sampleCollectionsForTabs.map((collection) => (
                  <CollectionCard
                    key={collection.id}
                    collection={collection}
                    images={getCollectionImages(collection)}
                    size="lg"
                  />
                ))}
              </div>
            ),
          },
          {
            value: "recommendations",
            label: "Recommendations",
            count: recommendations.length,
            content: <ContentGrid items={recommendations} columns="wide" hideActions />,
          },
        ]}
      />
    </PageContainer>
  );
}

async function OwnProfileHeader() {
  const viewer = await requireViewer();
  return (
    <ProfileHeader profile={viewer} actions={<ProfileActions username={viewer.username} />} />
  );
}
