import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-header";
import { StoryEditorSkeleton } from "@/features/guides/components/guide-editor-parts";
import { MapEditor } from "@/features/maps/components/map-editor";
import { getOwnMap, listPlaceSources } from "@/features/maps/data";
import { requireViewer } from "@/features/profile/data";

export const metadata: Metadata = { title: "Edit map" };

// A private, per-user page rendered on each request.
export const instant = false;

export default function EditMapPage({ params, searchParams }: PageProps<"/profile/maps/[id]">) {
  return (
    <PageContainer>
      <Suspense fallback={<StoryEditorSkeleton label="Loading map" />}>
        <Editor params={params} searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}

async function Editor({ params, searchParams }: PageProps<"/profile/maps/[id]">) {
  const [viewer, { id }, { view }] = await Promise.all([requireViewer(), params, searchParams]);
  const [map, source] = await Promise.all([getOwnMap(id), listPlaceSources()]);
  // Someone else's looks exactly like a missing one.
  if (!map) notFound();
  return (
    <MapEditor
      key={map.id}
      map={map}
      source={source}
      author={{
        username: viewer.username,
        displayName: viewer.displayName,
        avatarUrl: viewer.avatarUrl,
      }}
      initialMode={view === "preview" ? "preview" : "edit"}
    />
  );
}
