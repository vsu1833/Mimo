"use client";

import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Photo } from "@/components/ui/photo";
import { SearchField } from "@/components/ui/search-field";
import { useToast } from "@/components/ui/toast";
import { useAskLater } from "@/features/guides/components/audience";
import { itemTypeMeta, isItemType } from "@/features/library/item-types";
import {
  searchSavesForCollection,
  setCollectionMembership,
  type PickerItem,
} from "@/features/library/organize-actions";
import { callAction } from "@/lib/call-action";
import { cn } from "@/lib/utils";

/** Search the library and tick saves to put them in (or take them out of) a collection. */
export function AddSavesDialog({
  open,
  collection,
  onClose,
}: {
  open: boolean;
  collection: { id: string; name: string };
  onClose: () => void;
}) {
  if (!open) return null;
  return <AddSaves collection={collection} onClose={onClose} />;
}

function AddSaves({
  collection,
  onClose,
}: {
  collection: { id: string; name: string };
  onClose: () => void;
}) {
  const toast = useToast();
  const later = useAskLater();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ q: string; items: PickerItem[] } | null>(null);
  const [members, setMembers] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);

  // Debounced search over the whole library (not Trash).
  useEffect(() => {
    let live = true;
    const timer = setTimeout(
      () => {
        void callAction(() => searchSavesForCollection(collection.id, q)).then((result) => {
          if (live) setResults({ q, items: result.ok ? result.items : [] });
        });
      },
      q ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [collection.id, q]);

  async function toggle(item: PickerItem) {
    const member = !(members[item.id] ?? item.member);
    setBusy(item.id);
    const result = await callAction(() =>
      setCollectionMembership(collection.id, [item.id], member),
    );
    setBusy(null);
    if (!result.ok) {
      toast({ title: "That didn't work", description: result.error, tone: "error" });
      return;
    }
    setMembers((current) => ({ ...current, [item.id]: member }));
    later.note(collection.id, item.id, result.ask);
  }

  function close() {
    onClose();
    later.closing();
  }

  const added = Object.values(members).filter(Boolean).length;

  return (
    <Dialog
      open
      onClose={close}
      size="md"
      title={`Add to ${collection.name}`}
      description="Look through what you've saved and your library, and tick what belongs here."
      footer={<Button onClick={close}>{added ? `Done · ${added} added` : "Done"}</Button>}
    >
      <div className="grid gap-3">
        <SearchField
          aria-label="Search everything you have"
          placeholder="Search everything you have"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onClear={() => setQ("")}
          data-autofocus
        />
        {results === null ? (
          <p className="py-6 text-center text-sm text-ink-subtle" role="status">
            Loading…
          </p>
        ) : results.items.length ? (
          <ul
            className={cn(
              "-mx-2 grid max-h-[50dvh] grid-cols-1 gap-0.5 overflow-y-auto transition-opacity",
              results.q !== q && "opacity-60",
            )}
            aria-label="Everything you have"
          >
            {results.items.map((item) => {
              const member = members[item.id] ?? item.member;
              const Icon = isItemType(item.type) ? itemTypeMeta[item.type].icon : null;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => void toggle(item)}
                    disabled={busy === item.id}
                    aria-pressed={member}
                    className="flex w-full items-center gap-3 rounded-control px-2 py-1.5 text-left hover:bg-surface-muted disabled:opacity-60"
                  >
                    <span className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[0.5rem] bg-surface-muted text-ink-subtle">
                      <Photo
                        src={item.image}
                        fill
                        sizes="44px"
                        className="object-cover"
                        instead={Icon ? <Icon className="size-4" aria-hidden /> : null}
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">
                        {item.title}
                      </span>
                      <span className="block text-xs text-ink-subtle">
                        {isItemType(item.type) ? itemTypeMeta[item.type].label : null}
                      </span>
                    </span>
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full border",
                        member ? "border-ink bg-ink text-canvas" : "border-line-strong",
                      )}
                    >
                      {member ? <Check className="size-3.5" /> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-6 text-center text-sm text-ink-subtle">
            {q ? "Nothing matches that search." : "There's nothing to add yet."}
          </p>
        )}
      </div>
    </Dialog>
  );
}
