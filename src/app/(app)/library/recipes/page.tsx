import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Recipes" };

export default function RecipesPage() {
  return <LibraryPage sectionId="recipes" />;
}
