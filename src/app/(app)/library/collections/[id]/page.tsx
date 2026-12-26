import type { Metadata } from "next";
import { CollectionPage } from "@/features/library/components/collection-page";

export const metadata: Metadata = { title: "Collection" };

// A private, per-user page rendered on each request: the app shell's
// navigation (which reads the URL) can't be prerendered for an unknown id.
export const instant = false;

export default function CollectionRoute({
  params,
  searchParams,
}: PageProps<"/library/collections/[id]">) {
  return <CollectionPage params={params} searchParams={searchParams} />;
}
