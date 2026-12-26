import type { Metadata } from "next";
import { connectionsMetadata, PublicConnectionsPage } from "../public-connections";

export function generateMetadata({
  params,
}: PageProps<"/u/[username]/followers">): Promise<Metadata> {
  return connectionsMetadata(params, "followers");
}

export default function PublicFollowersPage({
  params,
  searchParams,
}: PageProps<"/u/[username]/followers">) {
  return (
    <PublicConnectionsPage params={params} searchParams={searchParams} direction="followers" />
  );
}
