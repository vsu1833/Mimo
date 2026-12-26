import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Saved" };

export default function SavedPage({ searchParams }: PageProps<"/saved">) {
  return <LibraryPage sectionId="saved" searchParams={searchParams} />;
}
