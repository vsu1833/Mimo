import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Archive" };

export default function ArchivePage({ searchParams }: PageProps<"/library/archive">) {
  return <LibraryPage sectionId="archive" searchParams={searchParams} />;
}
