import type { Metadata } from "next";
import { ShelvesPage } from "@/features/library/components/shelves-page";

export const metadata: Metadata = { title: "My Library" };

export default function MyLibraryPage() {
  return <ShelvesPage />;
}
