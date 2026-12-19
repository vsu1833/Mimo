import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Collections" };

export default function CollectionsPage() {
  return <LibraryPage sectionId="collections" />;
}
