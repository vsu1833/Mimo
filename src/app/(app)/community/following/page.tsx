import type { Metadata } from "next";
import { Arriving } from "@/components/ui/arriving";
import { Following, PostsSkeleton } from "@/features/community/components/community-page";

export const metadata: Metadata = { title: "Following" };

export default function FollowingPage() {
  return (
    <Arriving
      fallback={
        <div className="mt-5 lg:mr-76">
          <PostsSkeleton />
        </div>
      }
    >
      <Following />
    </Arriving>
  );
}
