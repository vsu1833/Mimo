import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Books" };

export default function BooksPage({ searchParams }: PageProps<"/library/books">) {
  return <LibraryPage sectionId="books" searchParams={searchParams} />;
}
