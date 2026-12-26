import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/components/library-page";

export const metadata: Metadata = { title: "Social posts" };

export default function SocialPage({ searchParams }: PageProps<"/saved/social">) {
  return <LibraryPage sectionId="social" searchParams={searchParams} />;
}
