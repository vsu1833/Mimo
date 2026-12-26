import type { Metadata } from "next";
import { MediaPage } from "@/features/media/components/media-page";

export const metadata: Metadata = { title: "Book" };

// A private, per-user page rendered on each request: the app shell's
// navigation (which reads the URL) can't be prerendered for an unknown id.
export const instant = false;

export default function MediaRoute({ params }: PageProps<"/library/books/[id]">) {
  return <MediaPage type="book" params={params} />;
}
