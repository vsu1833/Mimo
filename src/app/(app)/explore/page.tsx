import type { Metadata } from "next";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { ExploreView } from "./explore-view";

export const metadata: Metadata = { title: "Explore" };

export default function ExplorePage() {
  return (
    <PageContainer>
      <PageHeader
        eyebrow="Discover"
        title="Explore"
        description="People, collections and the things others love, from recipes to reading lists."
      />
      <ExploreView />
    </PageContainer>
  );
}
