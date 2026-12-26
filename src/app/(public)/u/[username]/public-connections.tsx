import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { getPublicProfile } from "@/features/profile/data";
import {
  ConnectionsSkeleton,
  ConnectionsView,
  queryFrom,
} from "@/features/social/components/connections-view";
import type { ConnectionDirection } from "@/features/social/people";

type Params = Promise<{ username: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function usernameFrom(value: string) {
  return decodeURIComponent(value).toLowerCase();
}

export async function connectionsMetadata(
  params: Params,
  direction: ConnectionDirection,
): Promise<Metadata> {
  const { username } = await params;
  const profile = await getPublicProfile(usernameFrom(username));
  if (!profile) return { title: "Profile not found", robots: { index: false } };
  return {
    title:
      direction === "followers"
        ? `People following ${profile.displayName} (@${profile.username})`
        : `People followed by ${profile.displayName} (@${profile.username})`,
    robots: { index: false },
  };
}

/** Someone's public followers or following list. Anyone can open it. */
export function PublicConnectionsPage({
  params,
  searchParams,
  direction,
}: {
  params: Params;
  searchParams: SearchParams;
  direction: ConnectionDirection;
}) {
  return (
    <PageContainer>
      <Arriving fallback={<ConnectionsSkeleton />}>
        <PublicConnections params={params} searchParams={searchParams} direction={direction} />
      </Arriving>
    </PageContainer>
  );
}

async function PublicConnections({
  params,
  searchParams,
  direction,
}: {
  params: Params;
  searchParams: SearchParams;
  direction: ConnectionDirection;
}) {
  const [{ username }, search] = await Promise.all([params, searchParams]);
  const profile = await getPublicProfile(usernameFrom(username));
  if (!profile) notFound();
  return (
    <ConnectionsView
      profile={profile}
      direction={direction}
      query={queryFrom(search)}
      own={false}
    />
  );
}
