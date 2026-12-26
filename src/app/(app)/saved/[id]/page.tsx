import type { Metadata } from "next";
import { SavedPage } from "@/features/saved/components/saved-page";

export const metadata: Metadata = { title: "Saved" };

// A private, per-user page rendered on each request: the app shell's
// navigation (which reads the URL) can't be prerendered for an unknown id.
export const instant = false;

export default function SavedItemRoute({ params }: PageProps<"/saved/[id]">) {
  return <SavedPage params={params} />;
}
