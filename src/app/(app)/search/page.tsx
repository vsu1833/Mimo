import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Everything" };

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return <LibraryPage sectionId="all" searchParams={searchParams} />;
}
