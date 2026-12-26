import type { Metadata } from "next";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { EXPLORE_PATH } from "@/features/auth/routes";
import { ExploreContent, ExploreSkeleton } from "@/features/discovery/components/explore-content";
import { parseExplore } from "@/features/discovery/filters";
import { readOwner } from "@/features/profile/reads";

export const metadata: Metadata = { title: "Explore" };

/** Explore inside the app. Signed-out visitors get `/discover` instead. */
export default function ExplorePage({ searchParams }: PageProps<"/explore">) {
  return (
    <PageContainer>
      <PageHeader title="Explore" />
      <Arriving fallback={<ExploreSkeleton inApp />}>
        <Explore searchParams={searchParams} />
      </Arriving>
    </PageContainer>
  );
}

async function Explore({ searchParams }: Pick<PageProps<"/explore">, "searchParams">) {
  const [viewer, params] = await Promise.all([readOwner(), searchParams]);
  return <ExploreContent state={parseExplore(params)} viewer={viewer} basePath={EXPLORE_PATH} />;
}
