import type { Metadata } from "next";
import Link from "next/link";
import { StatusScreen } from "@/components/feedback/status-screen";
import { buttonClasses } from "@/components/ui/button";

export const metadata: Metadata = { title: "Post not found", robots: { index: false } };

export default function PostNotFound() {
  return (
    <StatusScreen
      inMain
      eyebrow="Not available"
      title="This post isn't shared."
      description="The person who shared it may have taken it back or deleted it."
    >
      <Link href="/" className={buttonClasses()}>
        Go home
      </Link>
    </StatusScreen>
  );
}
