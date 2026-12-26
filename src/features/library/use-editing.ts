"use client";

import type { Route } from "next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

/** Whether an item's editor is open. Just added by hand (`?edit=1`), it opens by itself. */
export function useEditing() {
  const asked = useSearchParams().get("edit") === "1";
  const router = useRouter();
  const pathname = usePathname();
  const [editing, setEditing] = useState(asked);
  return {
    editing,
    edit: () => setEditing(true),
    close: () => {
      setEditing(false);
      // Going back closes it too, and then the address is already another page's.
      if (asked && window.location.pathname === pathname) {
        router.replace(pathname as Route, { scroll: false });
      }
    },
  };
}
