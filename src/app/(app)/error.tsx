"use client";

import { useEffect } from "react";
import { PageContainer } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { logger } from "@/lib/logger";

/** Error boundary for app screens: keeps the shell (navigation) usable. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    logger.error("App route error", { error });
  }, [error]);

  return (
    <PageContainer>
      <ErrorState
        title="This page couldn't load"
        description="Something went wrong on our side. Try again, or use the navigation to keep going."
        action={
          <Button variant="secondary" onClick={() => retry()}>
            Try again
          </Button>
        }
      />
    </PageContainer>
  );
}
