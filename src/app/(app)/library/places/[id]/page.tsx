import type { Metadata } from "next";
import { PlacePage } from "@/features/places/components/place-page";

export const metadata: Metadata = { title: "Place" };

// A private, per-user page rendered on each request: the app shell's
// navigation (which reads the URL) can't be prerendered for an unknown id.
export const instant = false;

export default function PlaceRoute({ params }: PageProps<"/library/places/[id]">) {
  return <PlacePage params={params} />;
}
