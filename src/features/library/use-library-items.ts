"use client";

import { startTransition, useOptimistic } from "react";
import { useToast } from "@/components/ui/toast";
import {
  deleteForever,
  moveToTrash,
  restoreFromTrash,
  setArchived,
  setFavorite,
  type LibraryActionResult,
} from "./actions";
import { retryEnrichment } from "@/features/enrichment/actions";
import { callSave } from "@/lib/call-action";
import { matchesList, type ListParams } from "./query";
import type { SectionScope } from "./sections";
import type { LibraryItem } from "./types";

type OptimisticAction =
  { kind: "patch"; id: string; patch: Partial<LibraryItem> } | { kind: "remove"; id: string };

export interface ItemHandlers {
  toggleFavorite: (item: LibraryItem) => void;
  archive: (item: LibraryItem) => void;
  unarchive: (item: LibraryItem) => void;
  trash: (item: LibraryItem) => void;
  restore: (item: LibraryItem) => void;
  deleteForever: (item: LibraryItem) => void;
  /** Reads the link or file again and re-runs the analysis. */
  retryDetails: (item: LibraryItem) => void;
}

/**
 * Server-rendered items plus optimistic updates. Changes show on the current
 * frame; when the Server Action finishes, the page re-renders with fresh data
 * and the optimistic layer is dropped. If the action fails, the layer is
 * dropped too, so the item returns to how it was, and an error toast explains.
 */
export function useLibraryItems(items: LibraryItem[], scope: SectionScope, params: ListParams) {
  const toast = useToast();
  const [optimisticItems, applyOptimistic] = useOptimistic(
    items,
    (current: LibraryItem[], action: OptimisticAction) => {
      if (action.kind === "remove") return current.filter((item) => item.id !== action.id);
      return current
        .map((item) => (item.id === action.id ? { ...item, ...action.patch } : item))
        .filter((item) => item.pending || matchesList(item, scope, params));
    },
  );

  function run(
    optimistic: OptimisticAction | null,
    action: () => Promise<LibraryActionResult>,
    onSuccess?: () => void,
  ) {
    return new Promise<boolean>((resolve) => {
      startTransition(async () => {
        if (optimistic) applyOptimistic(optimistic);
        const result = await callSave(action);
        if (!result.ok) {
          toast({ title: "That didn't work", description: result.error, tone: "error" });
        } else {
          onSuccess?.();
        }
        resolve(result.ok);
      });
    });
  }

  const now = () => new Date().toISOString();

  const handlers: ItemHandlers = {
    toggleFavorite: (item) =>
      void run({ kind: "patch", id: item.id, patch: { favorite: !item.favorite } }, () =>
        setFavorite(item.id, !item.favorite),
      ),
    archive: (item) =>
      void run(
        { kind: "patch", id: item.id, patch: { archivedAt: now() } },
        () => setArchived(item.id, true),
        () =>
          toast({
            title: "Archived",
            description: "Find it any time in Archive.",
            tone: "success",
            action: {
              label: "Undo",
              onClick: () => handlers.unarchive({ ...item, archivedAt: now() }),
            },
          }),
      ),
    unarchive: (item) =>
      void run({ kind: "patch", id: item.id, patch: { archivedAt: null } }, () =>
        setArchived(item.id, false),
      ),
    trash: (item) =>
      void run(
        { kind: "patch", id: item.id, patch: { deletedAt: now() } },
        () => moveToTrash(item.id),
        () =>
          toast({
            title: "Moved to Trash",
            description: "You can restore it from Trash.",
            tone: "success",
            action: {
              label: "Undo",
              onClick: () => handlers.restore({ ...item, deletedAt: now() }),
            },
          }),
      ),
    restore: (item) =>
      void run({ kind: "patch", id: item.id, patch: { deletedAt: null } }, () =>
        restoreFromTrash(item.id),
      ),
    deleteForever: (item) =>
      void run(
        { kind: "remove", id: item.id },
        () => deleteForever(item.id),
        () => toast({ title: "Deleted forever", tone: "success" }),
      ),
    retryDetails: (item) =>
      void run(
        { kind: "patch", id: item.id, patch: { enrichment: { status: "pending", error: null } } },
        () => retryEnrichment(item.id),
        () => toast({ title: "Reading details again", tone: "info" }),
      ),
  };

  return {
    items: optimisticItems,
    /** How many items optimistic updates added (+) or removed (−). */
    delta: optimisticItems.length - items.length,
    handlers,
  };
}
