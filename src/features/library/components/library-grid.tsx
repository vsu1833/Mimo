"use client";

import { useRouter } from "next/navigation";
import { startTransition, useOptimistic, useState, type ReactNode } from "react";
import { CardGrid } from "@/components/ui/card-grid";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { standsFor } from "@/features/guides/share";
import { itemHref } from "@/features/library/item-href";
import type { LibraryLayout } from "@/features/library/layouts";
import { reorderCollection, setCollectionMembership } from "@/features/library/organize-actions";
import type { LibraryItem } from "@/features/library/types";
import type { ItemHandlers } from "@/features/library/use-library-items";
import { useEnrichmentRefresh } from "@/features/library/use-enrichment-refresh";
import { callAction } from "@/lib/call-action";
import { CollectionPicker, type PickerMode } from "./collection-picker";
import { EditItemDialog } from "./edit-item-dialog";
import type { ItemMenuHandlers } from "./item-menu";
import type { EvenWall, Wall } from "@/features/library/wall";
import { LibraryCard } from "./library-card";
import { LibraryRow } from "./library-row";
import { TrashedItemDialog } from "./trashed-item-dialog";
import { PublishDialog } from "@/features/publishing/components/publish-dialog";

/** The manual collection a grid is showing, for remove/move/reorder. */
export interface GridCollection {
  id: string;
  name: string;
  /** Items are in collection order, so they can be moved up and down. */
  reorderable: boolean;
}

type GridChange = { kind: "remove"; id: string } | { kind: "order"; ids: string[] };

function applyChange(items: LibraryItem[], change: GridChange) {
  if (change.kind === "remove") return items.filter((item) => item.id !== change.id);
  const byId = new Map(items.map((item) => [item.id, item]));
  return change.ids.flatMap((id) => byId.get(id) ?? []);
}

/**
 * Saves as even rows of cards, a masonry wall or a list, with everything that
 * can be done to them: editing, collections, sharing and deleting.
 */
export function LibraryGrid({
  items: sourceItems,
  handlers,
  layout = "grid",
  wall = "wide",
  priorityCount = 0,
  collection,
  seen = null,
  more,
  className,
}: {
  items: LibraryItem[];
  collection?: GridCollection;
  /** In a public collection: what others see of it (see `standsFor`). */
  seen?: string[] | null;
  handlers: ItemHandlers;
  layout?: LibraryLayout;
  /** What its even rows are made for (see `wallFor`). */
  wall?: EvenWall;
  priorityCount?: number;
  /** Cards of something else on the same wall, after these. */
  more?: ReactNode[];
  className?: string;
}) {
  const toast = useToast();
  const router = useRouter();
  useEnrichmentRefresh(sourceItems);
  const [items, change] = useOptimistic(sourceItems, applyChange);
  const [picking, setPicking] = useState<{ id: string; mode: PickerMode } | null>(null);
  const byId = (id: string | null | undefined) => items.find((item) => item.id === id) ?? null;
  const [editing, setEditing] = useState<string | null>(null);
  const [recalling, setRecalling] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<LibraryItem | null>(null);
  const [publishing, setPublishing] = useState<string | null>(null);

  // Something that leaves Trash takes its window with it.
  const closing = (action: (item: LibraryItem) => void) => (item: LibraryItem) => {
    setRecalling(null);
    action(item);
  };

  const menuHandlers: ItemMenuHandlers = {
    ...handlers,
    restore: closing(handlers.restore),
    deleteForever: closing(handlers.deleteForever),
    // Everything has a page of its own, except while it's in Trash.
    open: (item) => {
      if (item.deletedAt) setRecalling(item.id);
      else router.push(itemHref(item.type, item.id));
    },
    edit: (item) => setEditing(item.id),
    confirmDeleteForever: setConfirming,
    addToCollection: (item) => setPicking({ id: item.id, mode: { kind: "add" } }),
    publish: (item) => setPublishing(item.id),
    collection: collection ? collectionHandlers(collection) : undefined,
  };

  function collectionHandlers(c: GridCollection): NonNullable<ItemMenuHandlers["collection"]> {
    const move = (item: LibraryItem, delta: -1 | 1) => {
      const ids = items.map((entry) => entry.id);
      const from = ids.indexOf(item.id);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= ids.length) return;
      [ids[from], ids[to]] = [ids[to], ids[from]];
      startTransition(async () => {
        change({ kind: "order", ids });
        const result = await callAction(() => reorderCollection(c.id, ids));
        if (!result.ok)
          toast({ title: "Couldn't reorder", description: result.error, tone: "error" });
      });
    };
    return {
      name: c.name,
      remove: (item) => {
        startTransition(async () => {
          change({ kind: "remove", id: item.id });
          const result = await callAction(() => setCollectionMembership(c.id, [item.id], false));
          toast(
            result.ok
              ? {
                  title: `Removed from ${c.name}`,
                  description: result.gone
                    ? "You still have it. Others don't see it there anymore."
                    : "You still have it.",
                }
              : { title: "That didn't work", description: result.error, tone: "error" },
          );
        });
      },
      move: (item) =>
        setPicking({ id: item.id, mode: { kind: "move", fromId: c.id, fromName: c.name } }),
      moveUp: c.reorderable ? (item) => move(item, -1) : undefined,
      moveDown: c.reorderable ? (item) => move(item, 1) : undefined,
      canMove: (item, delta) => {
        const to = items.findIndex((entry) => entry.id === item.id) + delta;
        return c.reorderable && to >= 0 && to < items.length;
      },
    };
  }

  const onlyYou = (item: LibraryItem) => seen !== null && !seen.includes(standsFor(item) ?? "");

  const dialogs = (
    <>
      <CollectionPicker
        item={byId(picking?.id)}
        mode={picking?.mode}
        onClose={() => setPicking(null)}
      />
      <EditItemDialog item={byId(editing)} onClose={() => setEditing(null)} />
      <TrashedItemDialog
        item={byId(recalling)}
        onClose={() => setRecalling(null)}
        handlers={menuHandlers}
      />
      <PublishDialog
        target={publishing ? { itemId: publishing } : null}
        onClose={() => setPublishing(null)}
      />
      <ConfirmDialog
        open={Boolean(confirming)}
        onClose={() => setConfirming(null)}
        onConfirm={() => confirming && menuHandlers.deleteForever(confirming)}
        title="Delete forever?"
        description={
          confirming
            ? `“${confirming.title}” will be permanently deleted. This can't be undone.${
                confirming.publication?.status === "published"
                  ? " What you shared about it stays in Community; you can take that back from your profile."
                  : ""
              }`
            : undefined
        }
        confirmLabel="Delete forever"
        tone="danger"
      />
    </>
  );

  if (layout === "list") {
    return (
      <>
        <div className="divide-y divide-line">
          {items.map((item) => (
            <LibraryRow key={item.id} item={item} handlers={menuHandlers} onlyYou={onlyYou(item)} />
          ))}
        </div>
        {dialogs}
      </>
    );
  }

  const shown: Wall = layout === "masonry" ? "masonry" : wall;
  return (
    <>
      <CardGrid layout={shown} className={className}>
        {items.map((item, index) => (
          <LibraryCard
            key={item.id}
            item={item}
            wall={shown}
            priority={index < priorityCount}
            handlers={menuHandlers}
            onlyYou={onlyYou(item)}
          />
        ))}
        {more}
      </CardGrid>
      {dialogs}
    </>
  );
}
