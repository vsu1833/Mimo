"use client";

import { useCallback } from "react";
import { useToast } from "@/components/ui/toast";

/**
 * Honest feedback for interface actions whose backend doesn't exist yet
 * (saving, following, editing...). Shows a toast instead of faking success.
 */
export function usePreviewNotice() {
  const toast = useToast();
  return useCallback(
    (action: string) =>
      toast({
        title: `${action} isn't available yet`,
        description:
          "This is a design preview with sample content. It goes live in an upcoming stage.",
      }),
    [toast],
  );
}
