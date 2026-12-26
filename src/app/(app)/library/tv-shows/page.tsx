import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "TV shows" };

export default function TvShowsPage({ searchParams }: PageProps<"/library/tv-shows">) {
  return <LibraryPage sectionId="tv-shows" searchParams={searchParams} />;
}
