"use client";

import { useShare } from "@/components/ui/share-button";
import { mapPath } from "./types";

/** Copies a map's link, or opens the device's share sheet. */
export function useShareMap() {
  const { copy, share } = useShare();
  return {
    copy: (slug: string) => copy(mapPath(slug)),
    share: (slug: string, title: string) => share(mapPath(slug), title),
  };
}
