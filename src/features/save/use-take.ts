"use client";

import { useState } from "react";
import { NO_TAKE, settledTake, type Take } from "@/features/reviews/schema";
import { useDraft } from "./drafts";

/**
 * How far someone is with what they're adding, and what they think of it. The
 * words survive closing the window by accident, like anything else typed
 * there. Sharing them never does: that has to be asked for again.
 */
export function useTake(key: string, start: Take = NO_TAKE) {
  const draft = useDraft(`review:${key}`, { review: start.review });
  const [rest, setRest] = useState<Omit<Take, "review">>(start);
  const take: Take = {
    status: rest.status,
    completedOn: rest.completedOn,
    rating: rest.rating,
    share: rest.share,
    review: draft.values.review,
  };
  return {
    take,
    /** What's saved: nothing that was filled in for a step gone back on. */
    settled: () => settledTake(take),
    change: ({ review, ...next }: Partial<Take>) => {
      if (review !== undefined) draft.set({ review });
      if (Object.keys(next).length) setRest((current) => ({ ...current, ...next }));
    },
    forget: draft.forget,
  };
}

export type TakeState = ReturnType<typeof useTake>;
