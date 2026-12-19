import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Notes & Quotes" };

export default function NotesPage() {
  return <LibraryPage sectionId="notes" />;
}
