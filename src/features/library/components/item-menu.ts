import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  FolderMinus,
  Archive,
  ArchiveRestore,
  Eye,
  FolderPlus,
  Globe,
  Heart,
  HeartOff,
  Pencil,
  RefreshCw,
  RotateCcw,
  Share2,
  Trash2,
} from "lucide-react";
import type { MenuEntry } from "@/components/ui/menu";
import type { LibraryItem } from "@/features/library/types";
import type { ItemHandlers } from "@/features/library/use-library-items";

/** Everything a card, row or the detail dialog can do with an item. */
export interface ItemMenuHandlers extends ItemHandlers {
  open: (item: LibraryItem) => void;
  edit: (item: LibraryItem) => void;
  /** Asks for confirmation, then deletes forever. */
  confirmDeleteForever: (item: LibraryItem) => void;
  /** Opens the collection picker for the item. */
  addToCollection: (item: LibraryItem) => void;
  /** Opens the share dialog (a new post, or the existing one). */
  publish: (item: LibraryItem) => void;
  /** Only inside a manual collection. */
  collection?: {
    name: string;
    remove: (item: LibraryItem) => void;
    move: (item: LibraryItem) => void;
    /** Only in collection order; undefined at the top/bottom. */
    moveUp?: (item: LibraryItem) => void;
    moveDown?: (item: LibraryItem) => void;
    canMove?: (item: LibraryItem, delta: -1 | 1) => boolean;
  };
}

function collectionEntries(item: LibraryItem, h: ItemMenuHandlers): MenuEntry[] {
  const c = h.collection;
  if (!c) return [];
  return [
    { type: "separator" },
    ...(c.moveUp && c.canMove?.(item, -1) !== false
      ? [{ label: "Move up", icon: ArrowUp, onSelect: () => c.moveUp!(item) }]
      : []),
    ...(c.moveDown && c.canMove?.(item, 1) !== false
      ? [{ label: "Move down", icon: ArrowDown, onSelect: () => c.moveDown!(item) }]
      : []),
    { label: "Move to another collection", icon: ArrowRightLeft, onSelect: () => c.move(item) },
    { label: `Remove from ${c.name}`, icon: FolderMinus, onSelect: () => c.remove(item) },
  ];
}

/** Links and uploads can be processed again unless they're being processed now. */
export function canReadAgain(item: LibraryItem) {
  const hasSource = Boolean(item.canonicalUrl ?? item.originalUrl) || item.files.length > 0;
  return (
    hasSource &&
    item.type !== "note" &&
    item.type !== "quote" &&
    item.enrichment.status !== "processing" &&
    item.enrichment.status !== "pending"
  );
}

/** The "..." menu for an item, depending on whether it's active, archived or in Trash. */
export function itemMenuEntries(item: LibraryItem, h: ItemMenuHandlers): MenuEntry[] {
  if (item.deletedAt) {
    return [
      { label: "Look at it", icon: Eye, onSelect: () => h.open(item) },
      { label: "Restore", icon: RotateCcw, onSelect: () => h.restore(item) },
      { type: "separator" },
      {
        label: "Delete forever",
        icon: Trash2,
        tone: "danger",
        onSelect: () => h.confirmDeleteForever(item),
      },
    ];
  }

  return [
    { label: "Open", icon: Eye, onSelect: () => h.open(item) },
    {
      label: item.favorite ? "Remove from favorites" : "Add to favorites",
      icon: item.favorite ? HeartOff : Heart,
      onSelect: () => h.toggleFavorite(item),
    },
    { label: "Edit details", icon: Pencil, onSelect: () => h.edit(item) },
    ...(canReadAgain(item)
      ? [{ label: "Read details again", icon: RefreshCw, onSelect: () => h.retryDetails(item) }]
      : []),
    { label: "Add to collection", icon: FolderPlus, onSelect: () => h.addToCollection(item) },
    {
      label:
        item.publication?.status === "published" ? "Edit what you shared" : "Share with Community",
      icon: item.publication?.status === "published" ? Globe : Share2,
      onSelect: () => h.publish(item),
    },
    ...collectionEntries(item, h),
    { type: "separator" },
    item.archivedAt
      ? { label: "Unarchive", icon: ArchiveRestore, onSelect: () => h.unarchive(item) }
      : { label: "Archive", icon: Archive, onSelect: () => h.archive(item) },
    { label: "Move to Trash", icon: Trash2, tone: "danger", onSelect: () => h.trash(item) },
  ];
}
