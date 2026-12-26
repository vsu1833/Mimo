import type { Metadata } from "next";
import { EditorBar } from "@/components/layout/editor-bar";
import { BackLink, PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileEditor } from "@/features/profile/components/profile-editor";
import { readOwner } from "@/features/profile/reads";

export const metadata: Metadata = { title: "Edit profile" };

export default function EditProfilePage() {
  return (
    <PageContainer>
      <Arriving fallback={<EditorSkeleton />}>
        <Editor />
      </Arriving>
    </PageContainer>
  );
}

async function Editor() {
  return <ProfileEditor viewer={await readOwner()} />;
}

function EditorSkeleton() {
  return (
    <div role="status" aria-label="Loading your profile">
      <EditorBar back={<BackLink href="/profile">Profile</BackLink>} status={null}>
        {null}
      </EditorBar>
      <div className="mx-auto max-w-5xl">
        <Skeleton className="mt-6 h-8 w-40 md:mt-8" />
        <div className="mt-9 grid gap-x-12 gap-y-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <Skeleton className="h-6 w-24" />
          <div className="grid gap-6">
            <Skeleton className="size-24 rounded-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
