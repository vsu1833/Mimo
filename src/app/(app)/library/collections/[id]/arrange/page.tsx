import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-header";
import { GuideEditor } from "@/features/guides/components/guide-editor";
import { StoryEditorSkeleton } from "@/features/guides/components/guide-editor-parts";
import { getOwnGuide, listGuideSource } from "@/features/guides/data";
import { requireViewer } from "@/features/profile/data";

export const metadata: Metadata = { title: "Arrange collection" };

// A private, per-user page rendered on each request, like the collection itself.
export const instant = false;

export default function ArrangeCollectionPage({
  params,
  searchParams,
}: PageProps<"/library/collections/[id]/arrange">) {
  return (
    <PageContainer>
      <Suspense fallback={<StoryEditorSkeleton label="Loading collection" />}>
        <Editor params={params} searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}

async function Editor({ params, searchParams }: PageProps<"/library/collections/[id]/arrange">) {
  const [viewer, { id }, { view }] = await Promise.all([requireViewer(), params, searchParams]);
  const [guide, source] = await Promise.all([getOwnGuide(id), listGuideSource(id)]);
  // Someone else's looks exactly like a missing one.
  if (!guide) notFound();
  return (
    <GuideEditor
      key={guide.id}
      guide={guide}
      source={{ name: guide.title, ...source }}
      author={{
        username: viewer.username,
        displayName: viewer.displayName,
        avatarUrl: viewer.avatarUrl,
      }}
      initialMode={view === "preview" ? "preview" : "edit"}
    />
  );
}
