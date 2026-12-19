import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { getSessionUser, requireViewer } from "@/features/profile/data";
import { ProfileEditor } from "@/features/profile/components/profile-editor";

export const metadata: Metadata = { title: "Edit profile" };

export default function EditProfilePage() {
  return (
    <PageContainer className="max-w-4xl">
      <Link
        href="/profile"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Back to profile
      </Link>
      <PageHeader
        title="Edit profile"
        description="Everything here is public except your account details."
      />
      <div className="mt-10">
        <Suspense fallback={<EditorSkeleton />}>
          <Editor />
        </Suspense>
      </div>
    </PageContainer>
  );
}

async function Editor() {
  const [viewer, user] = await Promise.all([requireViewer(), getSessionUser()]);
  return <ProfileEditor viewer={viewer} email={user?.email ?? null} />;
}

function EditorSkeleton() {
  return (
    <div className="grid gap-6" aria-hidden>
      <div className="size-28 animate-shimmer rounded-full bg-surface-muted" />
      <div className="aspect-[3/1] animate-shimmer rounded-card bg-surface-muted" />
      <div className="h-11 animate-shimmer rounded-control bg-surface-muted" />
      <div className="h-11 animate-shimmer rounded-control bg-surface-muted" />
    </div>
  );
}
