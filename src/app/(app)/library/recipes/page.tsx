import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Recipes" };

export default function RecipesPage({ searchParams }: PageProps<"/library/recipes">) {
  return <LibraryPage sectionId="recipes" searchParams={searchParams} />;
}
