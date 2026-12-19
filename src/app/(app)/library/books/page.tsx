import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Books" };

export default function BooksPage() {
  return <LibraryPage sectionId="books" />;
}
