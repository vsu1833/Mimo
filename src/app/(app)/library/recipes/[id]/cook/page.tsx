import type { Metadata } from "next";
import { CookPage } from "@/features/recipes/components/recipe-page";

export const metadata: Metadata = { title: "Cook Mode" };

export const instant = false;

export default function CookRoute({
  params,
  searchParams,
}: PageProps<"/library/recipes/[id]/cook">) {
  return <CookPage params={params} searchParams={searchParams} />;
}
