import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Collections" };

export default function CollectionsPage({ searchParams }: PageProps<"/library/collections">) {
  return <LibraryPage sectionId="collections" searchParams={searchParams} />;
}
