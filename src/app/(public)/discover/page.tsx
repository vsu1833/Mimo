import type { Metadata } from "next";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { siteConfig } from "@/config/site";
import { PUBLIC_EXPLORE_PATH } from "@/features/auth/routes";
import { ExploreContent, ExploreSkeleton } from "@/features/discovery/components/explore-content";
import { parseExplore } from "@/features/discovery/filters";

const description = `Reviews, people and collections shared publicly on ${siteConfig.name}.`;

export const metadata: Metadata = {
  title: "Explore",
  description,
  // Every filter is the same page as far as search engines are concerned.
  alternates: { canonical: PUBLIC_EXPLORE_PATH },
  openGraph: {
    type: "website",
    url: PUBLIC_EXPLORE_PATH,
    title: `Explore ${siteConfig.name}`,
    description,
    siteName: siteConfig.name,
  },
};

/**
 * Explore for anyone, no account needed. Signed-in people are sent to
 * `/explore`, which is the same content inside the app.
 */
export default function DiscoverPage({ searchParams }: PageProps<"/discover">) {
  return (
    <PageContainer>
      <PageHeader title="Explore" />
      <Arriving fallback={<ExploreSkeleton />}>
        <Discover searchParams={searchParams} />
      </Arriving>
    </PageContainer>
  );
}

async function Discover({ searchParams }: Pick<PageProps<"/discover">, "searchParams">) {
  const state = parseExplore(await searchParams);
  return <ExploreContent state={state} viewer={null} basePath={PUBLIC_EXPLORE_PATH} />;
}
