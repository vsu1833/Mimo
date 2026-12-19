import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentGridSkeleton } from "@/components/ui/skeleton";
import { HomeView } from "@/features/home/components/home-view";

export const metadata: Metadata = { title: "Home" };

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-content px-4 pt-5 pb-16 sm:px-6 lg:px-8">
          <ContentGridSkeleton />
        </div>
      }
    >
      <HomeView />
    </Suspense>
  );
}
