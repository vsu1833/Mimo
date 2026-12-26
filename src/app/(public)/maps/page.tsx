import { CommunityMaps, communityMapsMetadata } from "@/features/maps/components/community-maps";

export const metadata = communityMapsMetadata;

/** Community Maps for visitors. Signed-in people get `(app)/in/maps`. */
export default function MapsPage({ searchParams }: PageProps<"/maps">) {
  return <CommunityMaps signedIn={false} searchParams={searchParams} />;
}
