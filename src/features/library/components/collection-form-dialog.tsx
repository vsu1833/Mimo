"use client";

import dynamic from "next/dynamic";
import type { CollectionSummary } from "@/features/library/data";

// Only loaded when someone makes or edits a collection.
const CollectionForm = dynamic(() => import("./collection-form").then((m) => m.CollectionForm));

/** Create a collection, or edit this one. */
export function CollectionFormDialog({
  open,
  collection,
  onClose,
}: {
  open: boolean;
  /** Editing this collection; creating a new one when absent. */
  collection?: CollectionSummary;
  onClose: () => void;
}) {
  return open ? (
    <CollectionForm key={collection?.id ?? "new"} collection={collection} onClose={onClose} />
  ) : null;
}
