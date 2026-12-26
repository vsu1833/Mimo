"use client";

import { useShare } from "@/components/ui/share-button";
import { env } from "@/lib/env";
import { recommendationPath } from "./types";

/** Absolute link to a recommendation's public page. */
export function recommendationUrl(id: string) {
  return new URL(recommendationPath(id), env.NEXT_PUBLIC_APP_URL).toString();
}

/** Copies a recommendation's link, or opens the device's share sheet. */
export function useShareLink() {
  const { copy, share } = useShare();
  return {
    copy: (id: string) => copy(recommendationPath(id)),
    share: (id: string, title: string) => share(recommendationPath(id), title),
  };
}
