import type { Metadata } from "next";
import { PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { MoreMenu } from "@/features/library/components/library-menus";
import { LibrarySectionNav } from "@/features/library/components/library-section-nav";
import { ListHeader } from "@/features/library/components/list-header";
import { MapsSkeleton } from "@/features/maps/components/map-card";
import { SavedMaps } from "@/features/maps/components/saved-maps";
import { readSavedMaps } from "@/features/maps/reads";

export const metadata: Metadata = { title: "Saved maps" };

/** Community Maps the person saved. Only they can see which. */
export default function SavedMapsPage() {
  return (
    <PageContainer>
      <LibrarySectionNav space="everything" />
      <ListHeader
        title="Saved maps"
        description="Community Maps you saved. Only you can see this list."
      >
        <MoreMenu />
      </ListHeader>
      <section className="mt-5" aria-label="Saved maps">
        <Arriving fallback={<MapsSkeleton />}>
          <Saved />
        </Arriving>
      </section>
    </PageContainer>
  );
}

async function Saved() {
  return <SavedMaps initial={await readSavedMaps()} />;
}
