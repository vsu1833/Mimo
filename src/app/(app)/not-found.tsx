import type { Metadata } from "next";
import Link from "next/link";
import { StatusScreen } from "@/components/feedback/status-screen";
import { buttonClasses } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

/** Inside the app's layout, which already has the page's <main>. */
export default function NotFound() {
  return (
    <StatusScreen
      inMain
      eyebrow="404"
      title="Nothing saved here."
      description="The page you're looking for doesn't exist or may have moved."
    >
      <Link href="/home" className={buttonClasses()}>
        Go home
      </Link>
    </StatusScreen>
  );
}
