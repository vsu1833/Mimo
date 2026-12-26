import { Suspense } from "react";
import { BackLink, PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { Skeleton } from "@/components/ui/skeleton";
import { OthersSayAbout } from "@/features/community/components/others-say";
import { MoreLikeThis } from "@/features/library/components/more-like-this";
import { DetailSkeleton, TrashedNotice } from "@/features/library/components/tracker-page";
import { itemDetails } from "@/features/library/details";
import { readItemOf } from "@/features/library/item-page";
import { LinkNotes } from "@/features/saved/components/link-notes";
import { parseServings } from "../ingredients";
import { CookMode } from "./cook-mode";
import { RecipeDetail } from "./recipe-detail";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const back = <BackLink href="/library/recipes">Recipes</BackLink>;

async function loadRecipe(params: Params) {
  const { id } = await params;
  return readItemOf("recipe", id);
}

export function RecipePage({ params }: { params: Params }) {
  return (
    <PageContainer>
      <Arriving fallback={<DetailSkeleton back={back} />}>
        <RecipeContent params={params} />
      </Arriving>
    </PageContainer>
  );
}

async function RecipeContent({ params }: { params: Params }) {
  const item = await loadRecipe(params);
  if (item.deletedAt) return <TrashedNotice item={item} noun="recipe" back={back} />;
  return (
    <>
      <RecipeDetail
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

export function CookPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div role="status" aria-label="Loading" className="fixed inset-0 z-50 bg-canvas p-6">
          <Skeleton className="h-8 w-1/2" />
          <Skeleton className="mt-10 h-24 w-full max-w-2xl" />
        </div>
      }
    >
      <CookContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CookContent({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const item = await loadRecipe(params);
  if (item.deletedAt) {
    return (
      <PageContainer>
        <TrashedNotice item={item} noun="recipe" back={back} />
      </PageContainer>
    );
  }
  const query = await searchParams;
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const base = parseServings(
    typeof itemDetails(item).servings === "string" ? (itemDetails(item).servings as string) : null,
  );
  const servings = Number(one(query.servings));
  const scale = Number(one(query.scale));
  let factor = 1;
  if (base && Number.isInteger(servings) && servings >= 1 && servings <= 100)
    factor = servings / base;
  else if ([0.5, 2, 3].includes(scale)) factor = scale;
  return <CookMode item={item} factor={factor} />;
}
