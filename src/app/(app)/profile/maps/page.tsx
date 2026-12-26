import type { Metadata } from "next";
import { Suspense } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { MapsSkeleton } from "@/features/maps/components/map-card";
import { ManageMaps } from "@/features/maps/components/manage-maps";
import { NewMapButton } from "@/features/maps/components/new-map";
import { readOwnMaps } from "@/features/maps/reads";
import { RestrictionNotice } from "@/features/safety/components/restriction-notice";

export const metadata: Metadata = { title: "Your maps" };

export default function YourMapsPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Your maps"
        description="Places you've gathered for other people. Your own map stays private."
        actions={<NewMapButton variant="secondary" />}
      />
      <Suspense fallback={null}>
        <RestrictionNotice type="map" />
      </Suspense>
      <Arriving fallback={<MapsSkeleton count={3} className="mt-8" />}>
        <Maps />
      </Arriving>
    </PageContainer>
  );
}

async function Maps() {
  return <ManageMaps maps={await readOwnMaps()} />;
}
