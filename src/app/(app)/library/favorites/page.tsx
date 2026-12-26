import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Favorites" };

export default function FavoritesPage({ searchParams }: PageProps<"/library/favorites">) {
  return <LibraryPage sectionId="favorites" searchParams={searchParams} />;
}
