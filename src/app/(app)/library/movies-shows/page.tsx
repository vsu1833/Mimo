import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Movies & Shows" };

export default function MoviesShowsPage() {
  return <LibraryPage sectionId="movies-shows" />;
}
