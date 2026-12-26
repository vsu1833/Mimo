import type { Metadata } from "next";
import Link from "next/link";
import { StatusScreen } from "@/components/feedback/status-screen";
import { buttonClasses } from "@/components/ui/button";

export const metadata: Metadata = { title: "Collection not found", robots: { index: false } };

export default function CollectionNotFound() {
  return (
    <StatusScreen
      inMain
      eyebrow="Not available"
      title="This collection isn't available."
      description="The person who made it may have made it private or deleted it, or the link may be incomplete."
    >
      <Link href="/" className={buttonClasses()}>
        Go home
      </Link>
    </StatusScreen>
  );
}
