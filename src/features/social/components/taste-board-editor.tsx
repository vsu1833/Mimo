"use client";

import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useState, useTransition } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Photo } from "@/components/ui/photo";
import { useToast } from "@/components/ui/toast";
import { itemTypeMeta, type ItemType } from "@/features/library/item-types";
import type { PublicImage } from "@/features/publishing/types";
import { callAction } from "@/lib/call-action";
import { saveTasteBoard } from "../actions";
import { TASTE_BOARD_MAX } from "../people";

/** One of the owner's published recommendations, as the editor lists it. */
export interface BoardOption {
  id: string;
  title: string;
  type: ItemType;
  cover: PublicImage | null;
}

function Thumb({ option }: { option: BoardOption }) {
  const Icon = itemTypeMeta[option.type].icon;
  return (
    <span className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-muted text-ink-subtle">
      <Photo
        src={option.cover?.src}
        fill
        sizes="44px"
        className="object-cover"
        instead={<Icon className="size-4" aria-hidden />}
      />
    </span>
  );
}

function OptionText({ option }: { option: BoardOption }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-medium text-ink">{option.title}</span>
      <span className="block truncate text-xs text-ink-muted">
        {itemTypeMeta[option.type].label}
      </span>
    </span>
  );
}

/**
 * Lets the owner choose which published recommendations appear on their
 * Taste Board and in what order. Changes are saved together, so the public
 * board never shows a half-edited state.
 */
export function TasteBoardEditor({
  options,
  boardIds,
}: {
  /** All of the owner's published recommendations. */
  options: BoardOption[];
  /** What's on the board now, in order. */
  boardIds: string[];
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [ids, setIds] = useState<string[]>(boardIds);
  const [saving, startSaving] = useTransition();

  const byId = new Map(options.map((option) => [option.id, option]));
  const onBoard = ids.flatMap((id) => byId.get(id) ?? []);
  const available = options.filter((option) => !ids.includes(option.id));
  const full = onBoard.length >= TASTE_BOARD_MAX;
  const changed = ids.join() !== boardIds.join();

  const openEditor = () => {
    setIds(boardIds.filter((id) => byId.has(id)));
    setOpen(true);
  };

  const move = (index: number, delta: number) =>
    setIds((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const save = () =>
    startSaving(async () => {
      const result = await callAction(() => saveTasteBoard(ids));
      if (result.ok) {
        setOpen(false);
        toast({
          title: "Taste Board saved",
          description: ids.length
            ? "Everyone sees it on your profile."
            : "Your board is empty for now.",
          tone: "success",
        });
      } else {
        toast({ title: "Couldn't save your board", description: result.error, tone: "error" });
      }
    });

  return (
    <>
      <Button variant="secondary" size="sm" onClick={openEditor}>
        {boardIds.length ? "Edit board" : "Choose posts"}
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Your Taste Board"
        description={`Up to ${TASTE_BOARD_MAX} of your posts, shown first on your profile in this order.`}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving || !changed}>
              {saving ? "Saving…" : "Save board"}
            </Button>
          </>
        }
      >
        <section aria-labelledby="board-heading">
          <div className="flex items-baseline justify-between gap-3">
            <h3 id="board-heading" className="text-sm font-medium text-ink">
              On your board
            </h3>
            <span className="text-xs text-ink-subtle tabular-nums">
              {onBoard.length} of {TASTE_BOARD_MAX}
            </span>
          </div>
          {onBoard.length ? (
            <ol
              className="mt-2 divide-y divide-line border-y border-line"
              aria-label="On your board"
            >
              {onBoard.map((option, index) => (
                <li key={option.id} className="flex items-center gap-3 py-2">
                  <span className="w-5 shrink-0 text-center text-xs text-ink-subtle tabular-nums">
                    {index + 1}
                  </span>
                  <Thumb option={option} />
                  <OptionText option={option} />
                  <span className="flex shrink-0 items-center">
                    <IconButton
                      label={`Move ${option.title} up`}
                      size="sm"
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp aria-hidden />
                    </IconButton>
                    <IconButton
                      label={`Move ${option.title} down`}
                      size="sm"
                      disabled={index === onBoard.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown aria-hidden />
                    </IconButton>
                    <IconButton
                      label={`Remove ${option.title} from your Taste Board`}
                      size="sm"
                      onClick={() => setIds((current) => current.filter((id) => id !== option.id))}
                    >
                      <X aria-hidden />
                    </IconButton>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">Nothing yet. Add your favourites below.</p>
          )}
        </section>

        <section aria-labelledby="available-heading" className="mt-6">
          <h3 id="available-heading" className="text-sm font-medium text-ink">
            Your other posts
          </h3>
          {available.length ? (
            <ul
              className="mt-2 divide-y divide-line border-y border-line"
              aria-label="Your other posts"
            >
              {available.map((option) => (
                <li key={option.id} className="flex items-center gap-3 py-2">
                  <Thumb option={option} />
                  <OptionText option={option} />
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={full}
                    aria-label={`Add ${option.title} to your Taste Board`}
                    onClick={() => setIds((current) => [...current, option.id])}
                  >
                    <Plus aria-hidden />
                    Add
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">
              {options.length
                ? "Everything you've shared is on your board."
                : "Share something from your library first; then it can be featured here."}
            </p>
          )}
          {full && available.length ? (
            <p className="mt-3 text-[0.8125rem] text-ink-muted">
              Your board is full. Take something off to add another.
            </p>
          ) : null}
        </section>
      </Dialog>
    </>
  );
}
