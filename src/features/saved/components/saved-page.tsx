import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BackLink, PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { OthersSayAbout } from "@/features/community/components/others-say";
import { aiSetup } from "@/features/enrichment/ai/provider";
import { MoreLikeThis } from "@/features/library/components/more-like-this";
import { DetailSkeleton, TrashedNotice } from "@/features/library/components/tracker-page";
import { itemHref } from "@/features/library/item-href";
import { readContent, readItem } from "@/features/library/item-page";
import { isLibraryType, itemTypeMeta } from "@/features/library/item-types";
import { SAVED_PATH } from "@/features/library/paths";
import { SavedDetail } from "./saved-detail";

type Params = Promise<{ id: string }>;

const back = <BackLink href={SAVED_PATH}>Saved</BackLink>;

/** The page of anything that was saved and isn't on a shelf. */
export function SavedPage({ params }: { params: Params }) {
  return (
    <PageContainer>
      <Arriving fallback={<DetailSkeleton back={back} />}>
        <Content params={params} />
      </Arriving>
    </PageContainer>
  );
}

async function Content({ params }: { params: Params }) {
  const { id } = await params;
  const [item, content] = await Promise.all([readItem(id), readContent(id)]);
  // Someone else's looks exactly like a missing one.
  if (!item) notFound();
  if (item.deletedAt) {
    const { label } = itemTypeMeta[item.type];
    const noun = item.type === "pdf" ? label : label.toLowerCase();
    return <TrashedNotice item={item} noun={noun} back={back} />;
  }
  // A Reel that turned out to be a recipe is on its shelf now.
  if (isLibraryType(item.type)) redirect(itemHref(item.type, item.id));
  const { on, seesOwn } = aiSetup();
  return (
    <>
      <SavedDetail
        key={item.id}
        item={item}
        content={content}
        ai={{ on, seesOwn }}
        others={
          item.originalUrl ? (
            <Suspense fallback={null}>
              <OthersSayAbout item={item} />
            </Suspense>
          ) : null
        }
      />
      <Suspense fallback={null}>
        <MoreLikeThis item={item} />
      </Suspense>
    </>
  );
}
