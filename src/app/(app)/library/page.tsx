import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "All Saves" };

export default function LibraryAllPage() {
  return <LibraryPage sectionId="all" />;
}
