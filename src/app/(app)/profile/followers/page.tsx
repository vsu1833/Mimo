import type { Metadata } from "next";
import { OwnConnectionsPage } from "../own-connections";

export const metadata: Metadata = { title: "Followers" };

export default function FollowersPage({ searchParams }: PageProps<"/profile/followers">) {
  return <OwnConnectionsPage direction="followers" searchParams={searchParams} />;
}
