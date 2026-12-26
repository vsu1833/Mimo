import type { Metadata } from "next";
import { Suspense } from "react";
import { Arriving } from "@/components/ui/arriving";
import { Skeleton } from "@/components/ui/skeleton";
import { readOwner } from "@/features/profile/reads";
import { ManageRecommendations } from "@/features/publishing/components/manage-recommendations";
import { readOwnPublications } from "@/features/publishing/reads";
import { RestrictionNotice } from "@/features/safety/components/restriction-notice";

export const metadata: Metadata = { title: "Your posts" };

/** Everything someone has shared, to change, take back or share again. */
export default function OwnPostsPage() {
  return (
    <>
      <Suspense fallback={null}>
        <RestrictionNotice type="recommendation" />
      </Suspense>
      <Arriving fallback={<Skeleton className="mt-6 h-64 w-full rounded-panel" />}>
        <OwnPosts />
      </Arriving>
    </>
  );
}

async function OwnPosts() {
  const [viewer, publications] = await Promise.all([readOwner(), readOwnPublications()]);
  return (
    <ManageRecommendations
      publications={publications}
      author={{
        username: viewer.username,
        displayName: viewer.displayName,
        avatarUrl: viewer.avatarUrl,
      }}
    />
  );
}
