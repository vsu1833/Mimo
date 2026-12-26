import { PageContainer } from "@/components/layout/page-header";
import { Arriving } from "@/components/ui/arriving";
import { readOwner } from "@/features/profile/reads";
import {
  ConnectionsSkeleton,
  ConnectionsView,
  queryFrom,
} from "@/features/social/components/connections-view";
import type { ConnectionDirection } from "@/features/social/people";

interface Props {
  direction: ConnectionDirection;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The signed-in user's own followers or following list. */
export function OwnConnectionsPage(props: Props) {
  return (
    <PageContainer>
      <Arriving fallback={<ConnectionsSkeleton />}>
        <OwnConnections {...props} />
      </Arriving>
    </PageContainer>
  );
}

async function OwnConnections({ direction, searchParams }: Props) {
  const [viewer, params] = await Promise.all([readOwner(), searchParams]);
  return <ConnectionsView profile={viewer} direction={direction} query={queryFrom(params)} own />;
}
