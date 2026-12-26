"use client";

import type { Route } from "next";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { LOGIN_PATH } from "./routes";

const nothing = () => () => {};

/** Sign in, and come back to this page exactly as it is, filters included. */
export function signInHref(pathname: string, search: string) {
  return `${LOGIN_PATH}?next=${encodeURIComponent(pathname + search)}` as Route;
}

/**
 * `signInHref` for the current page. Reads the address bar rather than
 * `useSearchParams`, which would keep whatever uses it out of the page's
 * static shell.
 */
export function useSignInHref() {
  const pathname = usePathname();
  const search = useSyncExternalStore(
    nothing,
    () => window.location.search,
    () => "",
  );
  return signInHref(pathname, search);
}
