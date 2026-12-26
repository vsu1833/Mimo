import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Tags" };

export default function TagsPage({ searchParams }: PageProps<"/library/tags">) {
  return <LibraryPage sectionId="tags" searchParams={searchParams} />;
}
