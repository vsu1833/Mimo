import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Recently added" };

export default function RecentPage({ searchParams }: PageProps<"/library/recent">) {
  return <LibraryPage sectionId="recent" searchParams={searchParams} />;
}
