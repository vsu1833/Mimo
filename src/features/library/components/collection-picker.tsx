"use client";

import { Check, Folder } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useAskLater, useAudience } from "@/features/guides/components/audience";
import type { CollectionChoice } from "@/features/library/data";
import { COLLECTION_NAME_MAX } from "@/features/library/organize";
import {
  createCollection,
  moveItemToCollection,
  setCollectionMembership,
} from "@/features/library/organize-actions";
import type { LibraryItem } from "@/features/library/types";
import { VISIBILITIES, type Visibility } from "@/features/library/visibility";
import { callSave } from "@/lib/call-action";
import { pluralize } from "@/lib/format";
import { getJson } from "@/lib/own-api";
import { nameHas } from "@/lib/text-match";
import { cn } from "@/lib/utils";
import { VisibilityMark, visibilityWords } from "./visibility-mark";

export type PickerMode = { kind: "add" } | { kind: "move"; fromId: string; fromName: string };

/**
 * Chooses collections for one save. "add": tick any number of collections
 * (recently used first) or make a new one. "move": pick where to move it
 * from the current collection.
 */
export function CollectionPicker({
  item,
  mode = { kind: "add" },
  onClose,
}: {
  item: LibraryItem | null;
  mode?: PickerMode;
  onClose: () => void;
}) {
  if (!item) return null;
  return <PickerDialog key={item.id} item={item} mode={mode} onClose={onClose} />;
}

function PickerDialog({
  item,
  mode,
  onClose,
}: {
  item: LibraryItem;
  mode: PickerMode;
  onClose: () => void;
}) {
  const toast = useToast();
  const { ask } = useAudience();
  const later = useAskLater();
  const [choices, setChoices] = useState<CollectionChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [moving, setMoving] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let live = true;
    void getJson<CollectionChoice[]>(`/api/library/read/collections?item=${item.id}`).then(
      (found) => live && setChoices(found),
      () => live && setError("Your collections couldn't be loaded. Close this and try again."),
    );
    return () => {
      live = false;
    };
  }, [item.id]);

  const visible = (choices ?? []).filter(
    (choice) => (mode.kind !== "move" || choice.id !== mode.fromId) && nameHas(choice.name, q),
  );

  const moved = (to: string, gone?: boolean) =>
    toast({
      title: `Moved to ${to}`,
      description:
        gone && mode.kind === "move"
          ? `Others don't see it in ${mode.fromName} anymore.`
          : undefined,
      tone: "success",
    });

  function move(choice: CollectionChoice, fromId: string) {
    setMoving(choice.id);
    startTransition(async () => {
      const result = await callSave(() => moveItemToCollection(item.id, fromId, choice.id));
      setMoving(null);
      if (!result.ok) {
        toast({ title: "Couldn't move it", description: result.error, tone: "error" });
        return;
      }
      moved(choice.name, result.gone);
      onClose();
      ask([result.ask]);
    });
  }

  const mark = (id: string, member: boolean) =>
    setChoices((current) =>
      (current ?? []).map((entry) =>
        entry.id === id && entry.member !== member
          ? { ...entry, member, itemCount: Math.max(entry.itemCount + (member ? 1 : -1), 0) }
          : entry,
      ),
    );

  /** The tick shows at once, and goes back when it couldn't be saved. */
  async function toggle({ id, name, member }: CollectionChoice) {
    mark(id, !member);
    const result = await callSave(() => setCollectionMembership(id, [item.id], !member));
    if (result.ok) {
      later.note(id, item.id, result.ask);
      return;
    }
    mark(id, member);
    toast({
      title: member ? `Couldn't take it out of ${name}` : `Couldn't add it to ${name}`,
      description: result.error,
      tone: "error",
    });
  }

  function close() {
    onClose();
    later.closing();
  }

  function create() {
    const name = newName.trim();
    if (!name) return;
    startTransition(async () => {
      const result = await callSave(() =>
        createCollection({
          name,
          description: "",
          kind: "manual",
          visibility,
          itemIds: [item.id],
        }),
      );
      if (!result.ok) {
        toast({
          title: "Couldn't create the collection",
          description: result.error,
          tone: "error",
        });
        return;
      }
      const created = (member: boolean) => {
        setNewName("");
        setChoices((current) => [
          {
            id: result.id,
            name: result.name,
            visibility: result.visibility,
            member,
            itemCount: member ? 1 : 0,
            updatedAt: "",
          },
          ...(current ?? []),
        ]);
      };
      if (result.notAdded) {
        toast({
          title: `Created ${result.name}`,
          description: "This couldn't be added to it. Please try again.",
          tone: "error",
        });
        created(false);
        return;
      }
      if (mode.kind === "move") {
        const removed = await callSave(() =>
          setCollectionMembership(mode.fromId, [item.id], false),
        );
        if (!removed.ok) {
          toast({
            title: `Added to ${result.name}`,
            description: "It's still in the other collection too. Try removing it there.",
            tone: "error",
          });
        } else moved(result.name, removed.gone);
        onClose();
        ask([result.ask]);
        return;
      }
      created(true);
      later.note(result.id, item.id, result.ask);
      toast({ title: `Added to ${result.name}`, tone: "success" });
    });
  }

  return (
    <Dialog
      open
      onClose={close}
      size="sm"
      title={mode.kind === "move" ? "Move to collection" : "Add to collection"}
      description={
        mode.kind === "move" ? (
          <>
            “{item.title}” leaves {mode.fromName}.
          </>
        ) : (
          <>“{item.title}” can be in as many as you like.</>
        )
      }
      footer={
        <Button variant="secondary" onClick={close}>
          Done
        </Button>
      }
    >
      <div className="grid gap-3">
        {(choices?.length ?? 0) > 6 ? (
          <SearchField
            aria-label="Search collections"
            placeholder="Search collections"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            onClear={() => setQ("")}
            data-autofocus
          />
        ) : null}

        {error ? (
          <Notice tone="error">{error}</Notice>
        ) : choices === null ? (
          <div role="status" aria-label="Loading your collections" className="grid gap-5 py-2">
            {[0, 1, 2].map((key) => (
              <div key={key} className="flex items-center gap-3">
                <Skeleton className="size-5" />
                <Skeleton className="h-4 w-2/5" />
              </div>
            ))}
          </div>
        ) : visible.length ? (
          <ul
            className="-mx-2 grid max-h-72 grid-cols-1 gap-0.5 overflow-y-auto"
            aria-label="Your collections"
          >
            {visible.map((choice) => (
              <li key={choice.id}>
                <button
                  type="button"
                  onClick={() =>
                    mode.kind === "move" ? move(choice, mode.fromId) : void toggle(choice)
                  }
                  disabled={moving !== null}
                  aria-pressed={mode.kind === "add" ? choice.member : undefined}
                  className="flex w-full items-center gap-3 rounded-control px-2 py-2 text-left hover:bg-surface-muted disabled:opacity-60"
                >
                  {mode.kind === "move" ? (
                    <Folder className="size-4.5 shrink-0 text-ink-subtle" aria-hidden />
                  ) : (
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-4.5 shrink-0 items-center justify-center rounded-[0.3125rem] border transition-colors",
                        choice.member
                          ? "border-ink bg-ink text-canvas"
                          : "border-line-strong bg-surface",
                      )}
                    >
                      {choice.member ? <Check className="size-3" strokeWidth={3} /> : null}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{choice.name}</span>
                  <span className="flex shrink-0 items-center gap-2 text-[0.8125rem] text-ink-subtle">
                    {moving === choice.id ? "Moving…" : pluralize(choice.itemCount, "item")}
                    <VisibilityMark visibility={choice.visibility} short />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-2 text-sm text-ink-muted">
            {q
              ? "No collections match."
              : "You don't have any collections yet. Name your first one."}
          </p>
        )}

        <form
          className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-line pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            create();
          }}
        >
          <Input
            aria-label="Name of a new collection"
            autoComplete="off"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            maxLength={COLLECTION_NAME_MAX}
            placeholder="New collection"
            {...(choices !== null && choices.length <= 6 ? { "data-autofocus": true } : {})}
          />
          <Button
            type="submit"
            variant="secondary"
            className="h-10 pointer-coarse:h-11"
            disabled={!newName.trim() || isPending}
          >
            {mode.kind === "move" ? "Create and move" : "Create"}
          </Button>
          {newName.trim() ? (
            <div className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <SegmentedControl<Visibility>
                label="Who can see the new collection"
                value={visibility}
                onChange={setVisibility}
                options={VISIBILITIES.map((value) => ({
                  value,
                  label: visibilityWords[value].label,
                  icon: visibilityWords[value].icon,
                }))}
              />
              <span className="text-[0.8125rem] text-ink-muted">
                {visibility === "public" ? "It'll be on your profile." : "Only you can see it."}
              </span>
            </div>
          ) : null}
        </form>
      </div>
    </Dialog>
  );
}
