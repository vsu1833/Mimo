import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Games" };

export default function GamesPage({ searchParams }: PageProps<"/library/games">) {
  return <LibraryPage sectionId="games" searchParams={searchParams} />;
}
