import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Videos" };

export default function VideosPage({ searchParams }: PageProps<"/saved/videos">) {
  return <LibraryPage sectionId="videos" searchParams={searchParams} />;
}
