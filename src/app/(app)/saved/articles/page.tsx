import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Articles" };

export default function ArticlesPage({ searchParams }: PageProps<"/saved/articles">) {
  return <LibraryPage sectionId="articles" searchParams={searchParams} />;
}
