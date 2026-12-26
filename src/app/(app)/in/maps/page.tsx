import { CommunityMaps, communityMapsMetadata } from "@/features/maps/components/community-maps";

export const metadata = communityMapsMetadata;

/** Community Maps with the app around it, at the same address. */
export default function MapsPage({ searchParams }: PageProps<"/maps">) {
  return <CommunityMaps signedIn searchParams={searchParams} />;
}
