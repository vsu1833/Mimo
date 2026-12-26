import { PageContainer } from "@/components/layout/page-header";
import { libraryItem } from "@/components/shell/navigation";
import { Arriving } from "@/components/ui/arriving";
import { Skeleton } from "@/components/ui/skeleton";
import { SHELF_GRID } from "@/features/library/shelves";
import { getShelves } from "@/features/library/shelves-data";
import { keepForViewer } from "@/lib/server/viewer-cache";
import { MoreMenu } from "./library-menus";
import { LibrarySectionNav } from "./library-section-nav";
import { ListHeader } from "./list-header";
import { FindToAdd, ShelvesView } from "./shelves-view";

/** My Library: everything someone watches, reads, plays, visits and cooks, at a glance. */
export function ShelvesPage() {
  return (
    <PageContainer>
      <LibrarySectionNav space="library" />
      <ListHeader
        title={libraryItem.label}
        description="What you watch, read, play, visit and cook. It's private, except what you share."
      >
        <FindToAdd />
        <MoreMenu />
      </ListHeader>
      <Arriving fallback={<ShelvesSkeleton />}>
        <Shelves />
      </Arriving>
    </PageContainer>
  );
}

async function Shelves() {
  return <ShelvesView {...await readShelves()} />;
}

async function readShelves() {
  "use cache: private";
  keepForViewer();
  return getShelves();
}

function ShelvesSkeleton() {
  return (
    <div role="status" aria-label="Loading your library" className="mt-6">
      <div className={SHELF_GRID}>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index}>
            <Skeleton className="aspect-[2/1] w-full rounded-card sm:aspect-[8/3]" />
            <Skeleton className="mt-3 h-4 w-24" />
            <Skeleton className="mt-2 h-3 w-36" />
          </div>
        ))}
      </div>
    </div>
  );
}
