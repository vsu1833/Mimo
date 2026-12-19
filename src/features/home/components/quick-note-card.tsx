"use client";

import { Quote as QuoteIcon, StickyNote, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useLibrarySession } from "@/components/shell/library-session";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

/**
 * Interactive Quick Note card embedded directly as the first tile of the Home
 * masonry grid. Saves locally into the current browser preview session.
 */
export function QuickNoteCard() {
  const { addQuickEntry, quickNoteFocusTrigger } = useLibrarySession();
  const toast = useToast();
  const [mode, setMode] = useState<"note" | "quote">("note");
  const [text, setText] = useState("");
  const [attribution, setAttribution] = useState("");
  const [focused, setFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (quickNoteFocusTrigger > 0) {
      textareaRef.current?.focus();
    }
  }, [quickNoteFocusTrigger]);

  const trimmed = text.trim();
  const showControls = focused || trimmed.length > 0 || attribution.trim().length > 0;

  const submit = () => {
    if (!trimmed) return;
    addQuickEntry({
      text: trimmed,
      mode,
      attribution: mode === "quote" ? attribution : undefined,
    });
    setText("");
    setAttribution("");
    setFocused(false);
    toast({
      title: mode === "quote" ? "Quote added to preview" : "Quick note added to preview",
      description: "Saved locally for this browser session. Persistence arrives in a later stage.",
      tone: "success",
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      submit();
    }
  };

  return (
    <article
      aria-label="New quick note"
      className={cn(
        "flex min-h-[11.5rem] flex-col rounded-card border border-line bg-surface p-4 shadow-1 transition-colors duration-200 sm:p-5",
        showControls ? "border-line-strong" : "hover:border-line-strong",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-muted">
          {mode === "quote" ? "New quick quote" : "New quick note"}
        </span>
        {showControls ? (
          <div
            role="group"
            aria-label="Entry type"
            className="inline-flex items-center gap-0.5 rounded-full border border-line bg-surface-muted p-0.5"
          >
            <button
              type="button"
              onClick={() => setMode("note")}
              aria-pressed={mode === "note"}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.6875rem] font-medium transition-colors",
                mode === "note" ? "bg-surface-raised text-ink shadow-1" : "text-ink-muted",
              )}
            >
              <StickyNote className="size-2.5" aria-hidden />
              Note
            </button>
            <button
              type="button"
              onClick={() => setMode("quote")}
              aria-pressed={mode === "quote"}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.6875rem] font-medium transition-colors",
                mode === "quote" ? "bg-surface-raised text-ink shadow-1" : "text-ink-muted",
              )}
            >
              <QuoteIcon className="size-2.5" aria-hidden />
              Quote
            </button>
          </div>
        ) : null}
      </div>

      <label htmlFor="quick-note-input" className="sr-only">
        Write a quick thought, idea, or quote
      </label>
      <textarea
        ref={textareaRef}
        id="quick-note-input"
        rows={showControls ? 4 : 3}
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          if (!trimmed && !attribution.trim()) setFocused(false);
        }}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Start typing here..."
        className="mt-2.5 w-full flex-1 resize-none bg-transparent text-[0.9375rem] leading-relaxed text-ink placeholder:text-ink-muted/80 focus:outline-none"
      />

      {showControls && mode === "quote" ? (
        <input
          type="text"
          value={attribution}
          onChange={(event) => setAttribution(event.target.value)}
          placeholder="Attribution (optional)"
          aria-label="Quote attribution"
          className="mt-2 w-full rounded-lg border border-line bg-surface-muted/50 px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
        />
      ) : null}

      {showControls ? (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
          <span className="hidden text-[0.6875rem] text-ink-subtle sm:inline">Local preview</span>
          <div className="ml-auto flex items-center gap-1.5">
            {trimmed ? (
              <button
                type="button"
                onClick={() => {
                  setText("");
                  setAttribution("");
                  setFocused(false);
                }}
                aria-label="Clear quick note"
                className="inline-flex size-7 items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={!trimmed}
              onClick={submit}
              className="h-7 px-3 text-xs"
            >
              Add
            </Button>
          </div>
        </div>
      ) : null}
    </article>
  );
}
