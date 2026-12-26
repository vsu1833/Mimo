import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { buttonClasses } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { ExploreTabs } from "@/features/discovery/components/explore-tabs";
import { parseMaps } from "../filters";
import { MapsSkeleton } from "./map-card";
import { MapsDiscovery } from "./maps-discovery";
import { NewMapButton } from "./new-map";

const description = `Maps of places worth going to, made and shared by people on ${siteConfig.name}.`;

export const communityMapsMetadata: Metadata = {
  title: "Community Maps",
  description,
  // Every filter is the same page as far as search engines are concerned.
  alternates: { canonical: "/maps" },
  openGraph: {
    type: "website",
    url: "/maps",
    title: `Community Maps on ${siteConfig.name}`,
    description,
    siteName: siteConfig.name,
  },
};

type SearchParams = PageProps<"/maps">["searchParams"];

/** Published maps, for anyone: a part of Explore with an address of its own. */
export function CommunityMaps({
  signedIn,
  searchParams,
}: {
  signedIn: boolean;
  searchParams: SearchParams;
}) {
  return (
    <PageContainer>
      <PageHeader
        title="Community Maps"
        actions={
          <>
            {signedIn ? (
              <Link
                href="/profile/maps"
                className={buttonClasses({ variant: "ghost", className: "max-sm:hidden" })}
              >
                Your maps
              </Link>
            ) : null}
            <NewMapButton signedIn={signedIn} variant="secondary" />
          </>
        }
      />
      <ExploreTabs signedIn={signedIn} maps />
      <div className="mt-4">
        <Arriving fallback={<MapsSkeleton count={8} className="mt-6" />}>
          <Discovery signedIn={signedIn} searchParams={searchParams} />
        </Arriving>
      </div>
    </PageContainer>
  );
}

async function Discovery({
  signedIn,
  searchParams,
}: {
  signedIn: boolean;
  searchParams: SearchParams;
}) {
  return <MapsDiscovery state={parseMaps(await searchParams)} signedIn={signedIn} />;
}
