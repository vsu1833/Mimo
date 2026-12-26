import type { Metadata } from "next";
import { MediaPage } from "@/features/media/components/media-page";

export const metadata: Metadata = { title: "TV show" };

// A private, per-user page rendered on each request: the app shell's
// navigation (which reads the URL) can't be prerendered for an unknown id.
export const instant = false;

export default function MediaRoute({ params }: PageProps<"/library/tv-shows/[id]">) {
  return <MediaPage type="tv_show" params={params} />;
}
