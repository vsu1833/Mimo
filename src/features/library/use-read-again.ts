"use client";

import { useTransition } from "react";
import { useToast } from "@/components/ui/toast";
import { retryEnrichment } from "@/features/enrichment/actions";
import { callSave } from "@/lib/call-action";

/** Has a link or file read once more. The page it's on shows what comes of it by itself. */
export function useReadAgain(id: string) {
  const toast = useToast();
  const [pending, start] = useTransition();
  return {
    pending,
    readAgain: () =>
      start(async () => {
        const result = await callSave(() => retryEnrichment(id));
        if (!result.ok) {
          toast({ title: "That didn't work", description: result.error, tone: "error" });
        }
      }),
  };
}
