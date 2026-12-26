"use client";

import { Globe, Share2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { LibraryItem } from "@/features/library/types";
import { PublishDialog } from "./publish-dialog";

/** Shares a saved item with Community, or changes the post there is already. */
export function ShareButton({ item }: { item: LibraryItem }) {
  const [open, setOpen] = useState(false);
  if (item.deletedAt) return null;
  const live = item.publication?.status === "published";
  const Icon = live ? Globe : Share2;
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)} className="max-sm:px-2.5">
        <Icon className="max-sm:size-[1.125rem]" aria-hidden />
        <span className="max-sm:sr-only">{live ? "Shared" : "Share"}</span>
      </Button>
      <PublishDialog target={open ? { itemId: item.id } : null} onClose={() => setOpen(false)} />
    </>
  );
}
