"use client";

import {
  BookOpenText,
  Copy,
  ExternalLink,
  Eye,
  Folder,
  Loader2,
  MoreHorizontal,
  Pencil,
  Trash2,
  Wand2,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CoverArt } from "@/components/ui/cover-art";
import { iconButtonClasses } from "@/components/ui/button";
import { DropdownMenu, type MenuEntry } from "@/components/ui/menu";
import { useShare } from "@/components/ui/share-button";
import { useToast } from "@/components/ui/toast";
import { wholeCard } from "@/components/ui/whole-card";
import { useAudience } from "@/features/guides/components/audience";
import { collectionPath, guideEditorPath, guidePath } from "@/features/guides/types";
import type { CollectionSummary } from "@/features/library/data";
import { deleteCollection } from "@/features/library/organize-actions";
import { callAction } from "@/lib/call-action";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CollectionFormDialog } from "./collection-form-dialog";
import { useSwitchVisibility } from "./visibility-control";
import { VisibilityMark, visibilityWords } from "./visibility-mark";

/** A collection among others: its cover, its name, how much is in it and who can see it. */
export function CollectionTile({
  collection,
  priority,
}: {
  collection: CollectionSummary;
  priority?: boolean;
}) {
  return (
    <article className="group/card relative min-w-0">
      <CoverArt
        cover={collection.cover}
        images={collection.images}
        icon={collection.kind === "smart" ? Wand2 : Folder}
        priority={priority}
      />
      <div className="flex items-start gap-1 pt-2.5">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-ink">
            <Link href={collectionPath(collection.id) as Route} className={wholeCard}>
              {collection.name}
            </Link>
          </h3>
          <p className="mt-0.5 flex items-center gap-1.5 text-[0.8125rem] text-ink-muted">
            <span className="truncate">{pluralize(collection.itemCount, "item")}</span>
            {collection.kind === "smart" ? (
              <span title="Fills itself by its rules" className="shrink-0 text-ink-subtle">
                <Wand2 className="size-3.5" aria-hidden />
                <span className="sr-only">Smart collection</span>
              </span>
            ) : null}
            <span aria-hidden className="text-ink-subtle">
              ·
            </span>
            <VisibilityMark visibility={collection.visibility} />
          </p>
        </div>
        <CollectionMenu collection={collection} className="-mt-1.5 -mr-1.5" />
      </div>
    </article>
  );
}

/** Everything that can be done with a collection. */
export function CollectionMenu({
  collection,
  afterDelete,
  className,
}: {
  collection: CollectionSummary;
  /** Where to go once it's deleted (e.g. away from its own page). */
  afterDelete?: Route;
  className?: string;
}) {
  const toast = useToast();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, startTransition] = useTransition();
  const { copy } = useShare();
  const { choose } = useAudience();
  const switchTo = useSwitchVisibility(collection);
  const { id, name, slug } = collection;
  const open = collection.visibility === "public";
  const other = open ? "private" : "public";

  const remove = () =>
    startTransition(async () => {
      const result = await callAction(() => deleteCollection(collection.id));
      if (!result.ok) {
        toast({ title: "Couldn't delete it", description: result.error, tone: "error" });
        return;
      }
      toast({
        title: `Deleted ${collection.name}`,
        description: open
          ? "You still have everything that was in it. It's off your profile, too."
          : "You still have everything that was in it.",
      });
      if (afterDelete) router.push(afterDelete);
    });

  const items: MenuEntry[] = [
    { label: "Edit collection", icon: Pencil, onSelect: () => setEditing(true) },
    {
      label: `Make ${visibilityWords[other].label.toLowerCase()}`,
      icon: visibilityWords[other].icon,
      hint: visibilityWords[other].who,
      onSelect: () => startTransition(() => switchTo(other)),
    },
    { type: "separator" },
    ...(open
      ? ([
          { label: "Copy link", icon: Copy, onSelect: () => void copy(guidePath(slug)) },
          {
            label: "View as others see it",
            icon: ExternalLink,
            href: guidePath(slug) as Route,
          },
          {
            label: "Choose what others see",
            icon: Eye,
            onSelect: () => choose({ id, name }),
          },
        ] satisfies MenuEntry[])
      : []),
    {
      label: "Add sections and notes",
      icon: BookOpenText,
      href: guideEditorPath(id) as Route,
    },
    { type: "separator" },
    {
      label: "Delete collection",
      icon: Trash2,
      tone: "danger",
      onSelect: () => setConfirming(true),
    },
  ];

  return (
    <>
      <DropdownMenu
        label={`${name} options`}
        className="relative z-10 shrink-0 has-[[aria-expanded=true]]:z-30"
        items={items}
        renderTrigger={(props) => (
          <button
            {...props}
            type="button"
            aria-label={`${name} options`}
            aria-busy={busy}
            className={cn(iconButtonClasses({ size: "sm" }), className)}
          >
            {busy ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <MoreHorizontal aria-hidden />
            )}
          </button>
        )}
      />
      <CollectionFormDialog
        open={editing}
        collection={collection}
        onClose={() => setEditing(false)}
      />
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={remove}
        title={`Delete “${name}”?`}
        description={
          open
            ? "The collection goes away for everyone, and its link stops working. You keep everything in it."
            : "The collection goes away, but you keep everything in it."
        }
        confirmLabel="Delete collection"
        tone="danger"
      />
    </>
  );
}
