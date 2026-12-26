"use client";

import { Lock, Pencil } from "lucide-react";
import { startTransition, useOptimistic, useRef, useState } from "react";
import { panelBlank, panelCard, PanelGroup } from "@/components/layout/panel";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { NOTES_MAX } from "@/features/library/schema";
import { setNotes } from "@/features/library/tracker-actions";
import type { LibraryItem } from "@/features/library/types";
import { callSave } from "@/lib/call-action";

/** Writing a note where it's shown. The words come back if they couldn't be saved. */
function useNoteEditor(item: LibraryItem) {
  const toast = useToast();
  const [shown, show] = useOptimistic(item.notes);
  const [draft, setDraft] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => {
    setDraft(null);
    requestAnimationFrame(() => opener.current?.focus());
  };

  const save = () => {
    const text = draft?.trim() || null;
    close();
    if (text === item.notes) return;
    startTransition(async () => {
      show(text);
      const result = await callSave(() => setNotes(item.id, text ?? ""));
      if (result.ok) return;
      setDraft(draft);
      toast({ title: "Your note wasn't saved", description: result.error, tone: "error" });
    });
  };

  const form =
    draft === null ? null : (
      <form
        className="grid gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            save();
          } else if (event.key === "Escape") {
            // Closes only this, and only if nothing would be lost.
            event.preventDefault();
            event.stopPropagation();
            if (draft.trim() === (item.notes ?? "")) close();
          }
        }}
      >
        <Textarea
          autoFocus
          aria-label="Private notes"
          rows={4}
          maxLength={NOTES_MAX}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => {
            const { length } = event.target.value;
            event.target.setSelectionRange(length, length);
          }}
        />
        <div className="flex gap-2">
          <Button type="submit" size="sm">
            Save
          </Button>
          <Button size="sm" variant="ghost" onClick={close}>
            Cancel
          </Button>
        </div>
      </form>
    );
  return { shown, form, opener, edit: () => setDraft(shown ?? "") };
}

/** What someone wrote about it for themselves, on its own page. */
export function YourNotes({ item, placeholder }: { item: LibraryItem; placeholder: string }) {
  const { shown, form, opener, edit } = useNoteEditor(item);
  return (
    <PanelGroup
      id="your-notes"
      label={
        <>
          Private notes
          <span className="inline-flex items-center gap-1 text-xs font-normal text-ink-subtle">
            <Lock className="size-3" aria-hidden />
            Only you see them
          </span>
        </>
      }
      aside={
        shown && !form ? (
          <Button
            ref={opener}
            size="sm"
            variant="ghost"
            onClick={edit}
            aria-label="Edit your private notes"
          >
            <Pencil aria-hidden />
            Edit
          </Button>
        ) : null
      }
    >
      {form ??
        (shown ? (
          <div className={panelCard}>
            <p className="text-[0.9375rem] leading-relaxed break-words whitespace-pre-wrap text-ink">
              {shown}
            </p>
          </div>
        ) : (
          <button ref={opener} type="button" onClick={edit} className={panelBlank}>
            {placeholder}
          </button>
        ))}
    </PanelGroup>
  );
}
