import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Trash" };

export default function TrashPage({ searchParams }: PageProps<"/library/trash">) {
  return <LibraryPage sectionId="trash" searchParams={searchParams} />;
}
