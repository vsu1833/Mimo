import type { Metadata } from "next";
import { connectionsMetadata, PublicConnectionsPage } from "../public-connections";

export function generateMetadata({
  params,
}: PageProps<"/u/[username]/following">): Promise<Metadata> {
  return connectionsMetadata(params, "following");
}

export default function PublicFollowingPage({
  params,
  searchParams,
}: PageProps<"/u/[username]/following">) {
  return (
    <PublicConnectionsPage params={params} searchParams={searchParams} direction="following" />
  );
}
