import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Movies" };

export default function MoviesPage({ searchParams }: PageProps<"/library/movies">) {
  return <LibraryPage sectionId="movies" searchParams={searchParams} />;
}
