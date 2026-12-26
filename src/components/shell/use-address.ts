"use client";

import { usePathname } from "next/navigation";
import { publicPath } from "@/features/auth/routes";

/**
 * The address in the browser. While a public page is rendered on the server
 * with the app around it, the path is the app's own, which nobody ever sees.
 *
 * Pages with an id only know theirs once they're asked for. Whatever uses this
 * needs a `<Suspense>` around it, or nothing of those pages can be kept ready.
 */
export function useAddress() {
  return publicPath(usePathname());
}
