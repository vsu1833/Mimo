import type { Metadata } from "next";
import { OwnConnectionsPage } from "../own-connections";

export const metadata: Metadata = { title: "Following" };

export default function FollowingPage({ searchParams }: PageProps<"/profile/following">) {
  return <OwnConnectionsPage direction="following" searchParams={searchParams} />;
}
