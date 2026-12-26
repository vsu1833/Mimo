import type { Metadata } from "next";
import Link from "next/link";
import { StatusScreen } from "@/components/feedback/status-screen";
import { buttonClasses } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

/** Inside the public layout, which already has the page's <main>. */
export default function NotFound() {
  return (
    <StatusScreen
      inMain
      eyebrow="404"
      title="Nothing here"
      description="The page you're looking for doesn't exist, or it isn't shared any more."
    >
      <Link href="/explore" className={buttonClasses()}>
        Explore
      </Link>
    </StatusScreen>
  );
}
