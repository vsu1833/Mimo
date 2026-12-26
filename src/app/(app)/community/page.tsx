import type { Metadata } from "next";
import { Arriving } from "@/components/ui/arriving";
import {
  CommunityColumns,
  Discover,
  PostsSkeleton,
} from "@/features/community/components/community-page";
import { isItemType } from "@/features/library/item-types";

export const metadata: Metadata = { title: "Community" };

/** Posts from everyone, also for somebody who follows nobody yet. */
export default function DiscoverPage({ searchParams }: PageProps<"/community">) {
  return (
    <CommunityColumns>
      <Arriving fallback={<PostsSkeleton />}>
        <Chosen searchParams={searchParams} />
      </Arriving>
    </CommunityColumns>
  );
}

async function Chosen({ searchParams }: Pick<PageProps<"/community">, "searchParams">) {
  const { type } = await searchParams;
  return <Discover type={isItemType(type) ? type : null} />;
}
