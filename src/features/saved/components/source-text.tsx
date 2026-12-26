"use client";

import { ChevronDown, Loader2, Lock } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { Button, textLinkClasses } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { addOwnText, removeOwnText } from "@/features/enrichment/actions";
import { OWN_TEXT_MAX, type OwnTextKind } from "@/features/enrichment/own-text";
import { itemLinkInfo } from "@/features/library/details";
import type { LibraryItem } from "@/features/library/types";
import { callSave } from "@/lib/call-action";
import { getJson } from "@/lib/own-api";
import { useUnsavedWarning } from "@/lib/use-unsaved-warning";
import { cn } from "@/lib/utils";
import type { AiSetup } from "../notes-state";

const NAMES: Record<string, string> = {
  article: "text of the page",
  post: "text of the post",
  readme: "README",
  transcript: "transcript",
  pdf_text: "text of the document",
  image_text: "text in the picture",
  description: "full description",
};

type Shown = { status: "closed" | "loading" | "error" } | { status: "open"; content: string };

/** The text there is of it, loaded only when someone wants to read it. */
export function SourceText({
  item,
  text,
}: {
  item: LibraryItem;
  text: { kind: string; byHand: boolean };
}) {
  const toast = useToast();
  const id = useId();
  const [shown, setShown] = useState<Shown>({ status: "closed" });
  const [removing, startRemoving] = useTransition();
  const paper = text.kind === "article" && itemLinkInfo(item).paper;
  const name = paper ? "text of the paper" : (NAMES[text.kind] ?? "text");
  const open = shown.status === "open";

  const toggle = async () => {
    if (open) return setShown({ status: "closed" });
    setShown({ status: "loading" });
    try {
      const content = await getJson<string | null>(`/api/library/read/text?item=${item.id}`);
      setShown(content ? { status: "open", content } : { status: "error" });
    } catch {
      setShown({ status: "error" });
    }
  };

  const remove = () =>
    startRemoving(async () => {
      const result = await callSave(() => removeOwnText(item.id));
      toast(
        result.ok
          ? { title: `Removed the ${name}` }
          : { title: "That didn't work", description: result.error, tone: "error" },
      );
    });

  return (
    <section aria-label={`The ${name}`} className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          className={cn(textLinkClasses, "inline-flex items-center gap-1 text-sm")}
        >
          {open ? "Hide" : "Show"} the {name}
          {shown.status === "loading" ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <ChevronDown
              className={cn("size-3.5 transition-transform", open && "rotate-180")}
              aria-hidden
            />
          )}
        </button>
        {text.byHand ? (
          <span className="text-[0.8125rem] text-ink-muted">
            You added it.{" "}
            <button
              type="button"
              disabled={removing}
              onClick={remove}
              className={cn(textLinkClasses, "text-[0.8125rem]")}
            >
              Remove
            </button>
          </span>
        ) : null}
      </div>
      {shown.status === "open" ? (
        <div
          id={id}
          className="mt-4 text-[0.9375rem] leading-relaxed text-pretty break-words whitespace-pre-wrap text-ink"
        >
          {shown.content}
        </div>
      ) : shown.status === "error" ? (
        <p role="alert" className="mt-1.5 text-sm text-danger">
          It couldn&apos;t be loaded. Try again.
        </p>
      ) : null}
    </section>
  );
}

export const ADD_TEXT: Record<OwnTextKind, { action: string; label: string; how: string }> = {
  transcript: {
    action: "Add its transcript",
    label: "Transcript",
    how: "On YouTube, open the video's description and choose “Show transcript”. Select all of it, copy it, and paste it here.",
  },
  post: {
    action: "Add the text of the post",
    label: "Text of the post",
    how: "Copy the caption or the words of the post, and paste them here.",
  },
  article: {
    action: "Add its text",
    label: "Text of the page",
    how: "Copy the text from the page, and paste it here.",
  },
};

/** Where someone gives us what a page doesn't show: a transcript, a caption. */
export function AddTextForm({
  item,
  kind,
  ai,
  onDone,
}: {
  item: LibraryItem;
  kind: OwnTextKind;
  ai: AiSetup;
  onDone: () => void;
}) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const { label, how } = ADD_TEXT[kind];
  useUnsavedWarning(Boolean(text.trim()));

  const save = async () => {
    if (pending) return;
    setPending(true);
    setError(undefined);
    const result = await callSave(() => addOwnText(item.id, text));
    setPending(false);
    if (!result.ok) return setError(result.error);
    toast({ title: ai.seesOwn ? "Added. Making notes from it now" : "Added", tone: "success" });
    onDone();
  };

  return (
    <form
      className="grid gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !text.trim()) onDone();
      }}
    >
      <Field label={label} hint={how} error={error}>
        {(field) => (
          <Textarea
            {...field}
            autoFocus
            rows={7}
            maxLength={OWN_TEXT_MAX}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={pending || !text.trim()}>
          {pending ? "Adding…" : "Add"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <p className="ml-auto flex items-center gap-1 text-xs text-ink-subtle">
          <Lock className="size-3" aria-hidden />
          {ai.seesOwn ? "Only you see it. AI makes notes from it." : "Only you see it."}
        </p>
      </div>
    </form>
  );
}
