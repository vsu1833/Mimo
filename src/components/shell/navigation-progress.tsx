"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { linkAt, pageBehind } from "@/lib/page-behind";

/** After this long it isn't on its way any more. */
const GIVE_UP_MS = 30_000;

/** The page a click leads to, if it's another page of this app in this tab. */
function destination(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return null;
  }
  const url = pageBehind(linkAt(event));
  return url && url.pathname !== location.pathname ? url.pathname : null;
}

/**
 * A thin line along the top from a click on a link until its page is there.
 * It waits a moment before showing, so pages that open at once never flash it.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const [leaving, setLeaving] = useState<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onClick = (event: MouseEvent) => {
      if (!destination(event)) return;
      clearTimeout(timer);
      setLeaving(location.pathname);
      timer = setTimeout(() => setLeaving(null), GIVE_UP_MS);
    };
    // Before the link itself, which claims the click.
    document.addEventListener("click", onClick, { capture: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", onClick, { capture: true });
    };
  }, []);

  if (leaving === null || leaving !== pathname) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 origin-left animate-progress bg-ink"
    />
  );
}
