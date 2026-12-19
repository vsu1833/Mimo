"use client";

import { createContext, use, type ReactNode } from "react";
import type { Viewer } from "./types";

const ViewerContext = createContext<Promise<Viewer | null> | null>(null);

/**
 * Shares the signed-in user's profile with Client Components. The layout passes
 * the (unawaited) promise so the static shell renders immediately; components
 * that read it suspend behind their own `<Suspense>` boundary.
 */
export function ViewerProvider({
  viewer,
  children,
}: {
  viewer: Promise<Viewer | null>;
  children: ReactNode;
}) {
  return <ViewerContext value={viewer}>{children}</ViewerContext>;
}

/** The signed-in user's profile. Suspends until it has loaded. */
export function useViewer() {
  const promise = use(ViewerContext);
  if (!promise) throw new Error("useViewer must be used inside <ViewerProvider>");
  return use(promise);
}
