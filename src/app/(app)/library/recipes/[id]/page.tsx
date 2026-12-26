import type { Metadata } from "next";
import { RecipePage } from "@/features/recipes/components/recipe-page";

export const metadata: Metadata = { title: "Recipe" };

// A private, per-user page rendered on each request: the app shell's
// navigation (which reads the URL) can't be prerendered for an unknown id.
export const instant = false;

export default function RecipeRoute({ params }: PageProps<"/library/recipes/[id]">) {
  return <RecipePage params={params} />;
}
