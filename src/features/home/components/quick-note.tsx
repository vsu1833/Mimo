"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ATTRIBUTION_MAX, TEXT_MAX, type QuickNoteInput } from "@/features/library/schema";
import { cn } from "@/lib/utils";

const MODES = [
  { value: "note", label: "Note" },
  { value: "quote", label: "Quote" },
] as const;

/**
 * A place to write something down without opening anything. One line until it's
 * used on a phone; the text comes back if it couldn't be saved.
 */
export function QuickNote({ onSave }: { onSave: (input: QuickNoteInput) => Promise<boolean> }) {
  const [mode, setMode] = useState<"note" | "quote">("note");
  const [text, setText] = useState("");
  const [attribution, setAttribution] = useState("");
  const [focused, setFocused] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  const trimmed = text.trim();
  const open = focused || Boolean(trimmed) || Boolean(attribution.trim());

  async function submit() {
    if (!trimmed) return field.current?.focus();
    const said = attribution.trim();
    // Cleared right away: the note shows among the saves while it's being kept.
    setText("");
    setAttribution("");
    const saved = await onSave({
      mode,
      text: trimmed,
      attribution: mode === "quote" ? said : undefined,
    });
    if (saved) return setMode("note");
    // Nothing typed is lost, not even what was started in the meantime.
    setText((current) => (current.trim() ? `${trimmed}\n\n${current}` : trimmed));
    setAttribution((current) => current || said);
    field.current?.focus();
  }

  return (
    <form
      aria-label="Quick note"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void submit();
        }
      }}
      className={cn(
        "flex min-w-0 flex-col rounded-card border bg-surface transition-colors",
        open ? "border-line-strong" : "border-line hover:border-line-strong",
      )}
    >
      <textarea
        ref={field}
        aria-label={mode === "quote" ? "Quote" : "Quick note"}
        rows={open ? 3 : 1}
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={TEXT_MAX}
        placeholder={mode === "quote" ? "Write down a quote…" : "Write a quick note…"}
        className={cn(
          "field-sizing-content max-h-72 w-full flex-1 resize-none bg-transparent px-4 pt-3 text-[0.9375rem] leading-relaxed text-ink placeholder:text-ink-subtle focus:outline-none lg:min-h-20",
          mode === "quote" && "font-serif text-xl leading-snug",
          open ? "min-h-20 pb-2" : "pb-3",
        )}
      />
      {open && mode === "quote" ? (
        <input
          type="text"
          aria-label="Who said it (optional)"
          placeholder="Who said it (optional)"
          value={attribution}
          onChange={(event) => setAttribution(event.target.value)}
          maxLength={ATTRIBUTION_MAX}
          className="border-t border-line bg-transparent px-4 py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none pointer-coarse:text-base"
        />
      ) : null}
      <div className={cn("flex items-center gap-2 px-2.5 pb-2.5", !open && "max-lg:hidden")}>
        <SegmentedControl label="What it is" options={[...MODES]} value={mode} onChange={setMode} />
        <span className="ml-auto text-xs text-ink-subtle max-sm:hidden">Only you see it</span>
        <Button
          type="submit"
          size="sm"
          variant={trimmed ? "primary" : "secondary"}
          disabled={!trimmed}
          className="max-sm:ml-auto"
        >
          Add
        </Button>
      </div>
    </form>
  );
}
