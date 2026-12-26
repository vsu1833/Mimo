import type { Metadata } from "next";
import { Arriving } from "@/components/ui/arriving";
import { Skeleton } from "@/components/ui/skeleton";
import { listMapPlaces } from "@/features/library/data";
import { toMapEntry } from "@/features/places/map-entries";
import { keepForViewer } from "@/lib/server/viewer-cache";
import { MapView } from "./map-view";

export const metadata: Metadata = { title: "Map" };

export default function MapPage() {
  return (
    <Arriving fallback={<MapSkeleton />}>
      <MapData />
    </Arriving>
  );
}

/** Only the signed-in person's own places (Row Level Security checks again). */
async function MapData() {
  return <MapView places={await readPlaces()} />;
}

async function readPlaces() {
  "use cache: private";
  keepForViewer();
  return (await listMapPlaces()).map(toMapEntry);
}

function MapSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading your map"
      className="flex min-h-96 flex-col max-md:h-[calc(100dvh-3.5rem-var(--spacing-bottomnav)-env(safe-area-inset-bottom))] md:h-[calc(100dvh-var(--spacing-topbar))] lg:grid lg:grid-cols-[minmax(21rem,25rem)_1fr]"
    >
      <div className="grid content-start gap-3 px-4 pt-5 pb-3 sm:px-6 md:pt-6 lg:pl-8">
        <Skeleton className="h-9 w-24" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-8 w-3/4" />
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-14 w-full max-lg:hidden" />
        ))}
      </div>
      <Skeleton className="flex-1 rounded-none" />
    </div>
  );
}
