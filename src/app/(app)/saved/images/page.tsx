import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Images" };

export default function ImagesPage({ searchParams }: PageProps<"/saved/images">) {
  return <LibraryPage sectionId="images" searchParams={searchParams} />;
}
