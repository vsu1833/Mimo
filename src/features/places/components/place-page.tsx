import { Suspense } from "react";
import { BackLink, PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { OthersSayAbout } from "@/features/community/components/others-say";
import { MoreLikeThis } from "@/features/library/components/more-like-this";
import { DetailSkeleton, TrashedNotice } from "@/features/library/components/tracker-page";
import { readItemOf } from "@/features/library/item-page";
import { LinkNotes } from "@/features/saved/components/link-notes";
import { PlaceDetail } from "./place-detail";

type Params = Promise<{ id: string }>;

const back = <BackLink href="/library/places">Places</BackLink>;

export function PlacePage({ params }: { params: Params }) {
  return (
    <PageContainer>
      <Arriving fallback={<DetailSkeleton back={back} />}>
        <PlaceContent params={params} />
      </Arriving>
    </PageContainer>
  );
}

async function PlaceContent({ params }: { params: Params }) {
  const { id } = await params;
  const item = await readItemOf("place", id);
  if (item.deletedAt) return <TrashedNotice item={item} noun="place" back={back} />;
  return (
    <>
      <PlaceDetail
        key={item.id}
        item={item}
        notes={
          <Suspense fallback={null}>
            <LinkNotes item={item} />
          </Suspense>
        }
        others={
          <Suspense fallback={null}>
            <OthersSayAbout item={item} />
          </Suspense>
        }
      />
      <Suspense fallback={null}>
        <MoreLikeThis item={item} />
      </Suspense>
    </>
  );
}
