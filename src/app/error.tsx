"use client";

import Link from "next/link";
import { useEffect } from "react";
import { StatusScreen } from "@/components/feedback/status-screen";
import { Button, buttonClasses } from "@/components/ui/button";
import { logger } from "@/lib/logger";

export default function ErrorBoundary({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    logger.error("Route error boundary caught an error", { error });
  }, [error]);

  const digest =
    error instanceof Error && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : undefined;

  return (
    <StatusScreen
      eyebrow="Something went wrong"
      title="We hit a snag."
      description={`This page couldn't load. Try again, or head back home.${digest ? ` (Reference: ${digest})` : ""}`}
    >
      <Button onClick={() => retry()}>Try again</Button>
      <Link href="/" className={buttonClasses({ variant: "secondary" })}>
        Go home
      </Link>
    </StatusScreen>
  );
}
