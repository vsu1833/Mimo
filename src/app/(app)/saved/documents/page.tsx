import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Documents" };

export default function DocumentsPage({ searchParams }: PageProps<"/saved/documents">) {
  return <LibraryPage sectionId="documents" searchParams={searchParams} />;
}
