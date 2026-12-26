"use client";

import { useEffect } from "react";
import { useViewer } from "@/features/profile/viewer-context";

/** Which account this browser's tabs are showing. */
const KEY = "account";

function remember(id: string | null) {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage unavailable: other tabs notice when they next ask the server.
  }
}

/**
 * Keeps every open tab on one account: after logging out, or in as someone
 * else, the other tabs reload rather than go on showing the last person's
 * things.
 */
export function OneAccount() {
  const id = useViewer()?.id;
  useEffect(() => {
    if (!id) return;
    remember(id);
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY && event.newValue !== id) window.location.reload();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [id]);
  return null;
}

/** On the log in page: nobody is signed in here now. */
export function NoAccount() {
  useEffect(() => remember(null), []);
  return null;
}
