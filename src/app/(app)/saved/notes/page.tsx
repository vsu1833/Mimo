import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Notes & quotes" };

export default function NotesPage({ searchParams }: PageProps<"/saved/notes">) {
  return <LibraryPage sectionId="notes" searchParams={searchParams} />;
}
