"use client";

import { useShare } from "@/components/ui/share-button";
import { guidePath } from "./types";

/** Copies a public collection's link, or opens the device's share sheet. */
export function useShareGuide() {
  const { copy, share } = useShare();
  return {
    copy: (slug: string) => copy(guidePath(slug)),
    share: (slug: string, title: string) => share(guidePath(slug), title),
  };
}
