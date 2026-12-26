import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Websites" };

export default function WebsitesPage({ searchParams }: PageProps<"/saved/websites">) {
  return <LibraryPage sectionId="websites" searchParams={searchParams} />;
}
