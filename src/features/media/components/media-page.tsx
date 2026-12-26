import { Suspense } from "react";
import { BackLink, PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { OthersSayAbout } from "@/features/community/components/others-say";
import { MoreLikeThis } from "@/features/library/components/more-like-this";
import { DetailSkeleton, TrashedNotice } from "@/features/library/components/tracker-page";
import { itemDetails } from "@/features/library/details";
import { shelfHref } from "@/features/library/item-href";
import { readContent, readItemOf } from "@/features/library/item-page";
import type { MediaType } from "@/features/library/tracker-schema";
import { aboutKey } from "@/features/lookup/about/address";
import { LinkNotes } from "@/features/saved/components/link-notes";
import { MEDIA_CONFIG } from "../config";
import { MediaDetail } from "./media-detail";

type Params = Promise<{ id: string }>;

/** A film, show, book or game's own page. */
export function MediaPage({ type, params }: { type: MediaType; params: Params }) {
  return (
    <PageContainer>
      <Arriving fallback={<DetailSkeleton back={<Back type={type} />} ratio={2 / 3} />}>
        <MediaContent type={type} params={params} />
      </Arriving>
    </PageContainer>
  );
}

function Back({ type }: { type: MediaType }) {
  return <BackLink href={shelfHref(type)}>{MEDIA_CONFIG[type].section}</BackLink>;
}

async function MediaContent({ type, params }: { type: MediaType; params: Params }) {
  const { id } = await params;
  const [item, { about }] = await Promise.all([readItemOf(type, id), readContent(id)]);
  if (item.deletedAt) {
    return <TrashedNotice item={item} noun={MEDIA_CONFIG[type].noun} back={<Back type={type} />} />;
  }
  // What was kept may be about another one: a wrong film can be corrected.
  const known =
    about?.key ===
    aboutKey({
      type,
      title: item.title,
      url: item.canonicalUrl ?? item.originalUrl,
      details: itemDetails(item),
    })
      ? about
      : null;
  return (
    <>
      <MediaDetail
        key={item.id}
        item={item}
        type={type}
        known={known?.about ?? null}
        outdated={!known || known.old}
        notes={<LinkNotes item={item} />}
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
