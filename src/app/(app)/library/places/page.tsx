import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Places" };

export default function PlacesPage({ searchParams }: PageProps<"/library/places">) {
  return <LibraryPage sectionId="places" searchParams={searchParams} />;
}
