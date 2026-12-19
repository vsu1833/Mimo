"use client";

import { useEffect } from "react";
import { StatusScreen } from "@/components/feedback/status-screen";
import { themeScript } from "@/components/theme/theme-script";
import { Button } from "@/components/ui/button";
import { logger } from "@/lib/logger";
import "./globals.css";

/**
 * Last-resort boundary that replaces the root layout when it fails, so it
 * renders its own document, styles and theme.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    logger.error("Global error boundary caught an error", { error });
  }, [error]);

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <title>Something went wrong</title>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-screen flex-col">
        <StatusScreen
          eyebrow="Unexpected error"
          title="We hit a snag."
          description="The app couldn't load. Please try again in a moment."
        >
          <Button onClick={() => retry()}>Try again</Button>
        </StatusScreen>
      </body>
    </html>
  );
}
