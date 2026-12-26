"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { CollectionFormDialog } from "./collection-form-dialog";

/** Starts a new collection. */
export function NewCollectionButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        <Plus aria-hidden />
        New collection
      </button>
      <CollectionFormDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
