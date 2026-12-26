import type { Metadata } from "next";
import Link from "next/link";
import { StatusScreen } from "@/components/feedback/status-screen";
import { buttonClasses } from "@/components/ui/button";

export const metadata: Metadata = { title: "Map not found", robots: { index: false } };

export default function MapNotFound() {
  return (
    <StatusScreen
      inMain
      eyebrow="Not available"
      title="This map isn't shared."
      description="It may have been unpublished or deleted by the person who made it, or the link may be incomplete."
    >
      <Link href="/maps" className={buttonClasses()}>
        Browse Community Maps
      </Link>
    </StatusScreen>
  );
}
