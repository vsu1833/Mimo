"use client";

import { useState } from "react";
import { DialogPanel } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { saveNote } from "@/features/library/save-actions";
import { ATTRIBUTION_MAX, SOURCE_TITLE_MAX, TEXT_MAX, TITLE_MAX } from "@/features/library/schema";
import { callSave } from "@/lib/call-action";
import { cn } from "@/lib/utils";
import { useDraft } from "../drafts";
import { ADD_KINDS } from "../kinds";
import { NoteField, OptionalField, revealFirstError, SaveFooter } from "./form-parts";

const EMPTY = { text: "", title: "", attribution: "", sourceTitle: "", notes: "" };

/** A note, or a quote with who said it. */
export function TextForm({
  mode,
  start = "",
  onBack,
  onClose,
  onSaved,
}: {
  mode: "note" | "quote";
  /** Words that were brought along. */
  start?: string;
  onBack: () => void;
  onClose: () => void;
  onSaved: (saved: { id: string; title: string }) => void;
}) {
  const quote = mode === "quote";
  const draft = useDraft(start ? `${mode}:${start}` : mode, { ...EMPTY, text: start });
  const { values } = draft;
  const [errors, setErrors] = useState<Partial<Record<keyof typeof EMPTY, string>>>({});
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const change = (next: Partial<typeof EMPTY>) => {
    draft.set(next);
    setErrors({});
    setError(undefined);
  };

  async function save() {
    if (pending) return;
    if (!values.text.trim()) {
      setErrors({ text: quote ? "Write the quote first." : "Write something first." });
      revealFirstError();
      return;
    }
    setPending(true);
    setError(undefined);
    const result = await callSave(() =>
      saveNote({
        mode,
        text: values.text,
        title: quote ? "" : values.title,
        attribution: quote ? values.attribution : "",
        sourceTitle: quote ? values.sourceTitle : "",
        notes: quote ? values.notes : "",
      }),
    );
    setPending(false);
    if (result.ok) {
      draft.forget();
      onSaved({ id: result.id, title: values.title.trim() || values.text.trim().split("\n")[0] });
      return;
    }
    setError(result.error);
    if ("fieldErrors" in result && result.fieldErrors) {
      setErrors(result.fieldErrors);
      revealFirstError();
    }
  }

  return (
    <DialogPanel
      title={ADD_KINDS[mode].title}
      onBack={onBack}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      footer={
        <SaveFooter
          label={quote ? "Save quote" : "Save note"}
          pending={pending}
          error={error}
          onCancel={onClose}
        />
      }
    >
      <div
        className="grid gap-4"
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
          event.preventDefault();
          void save();
        }}
      >
        <Field label={quote ? "Quote" : "Note"} error={errors.text}>
          {(field) => (
            <Textarea
              {...field}
              autoFocus
              data-autofocus
              rows={quote ? 4 : 7}
              maxLength={TEXT_MAX}
              placeholder={quote ? "The words worth keeping…" : "What's on your mind?"}
              value={values.text}
              disabled={pending}
              onChange={(event) => change({ text: event.target.value })}
              className={cn(quote && "font-serif text-xl leading-snug pointer-coarse:text-xl")}
            />
          )}
        </Field>
        {quote ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Who said it" error={errors.attribution}>
                {(field) => (
                  <Input
                    {...field}
                    maxLength={ATTRIBUTION_MAX}
                    placeholder="Optional"
                    value={values.attribution}
                    disabled={pending}
                    onChange={(event) => change({ attribution: event.target.value })}
                  />
                )}
              </Field>
              <Field label="Where it's from" error={errors.sourceTitle}>
                {(field) => (
                  <Input
                    {...field}
                    maxLength={SOURCE_TITLE_MAX}
                    placeholder="A book, film or talk (optional)"
                    value={values.sourceTitle}
                    disabled={pending}
                    onChange={(event) => change({ sourceTitle: event.target.value })}
                  />
                )}
              </Field>
            </div>
            <NoteField
              value={values.notes}
              onChange={(notes) => change({ notes })}
              disabled={pending}
              error={errors.notes}
            />
          </>
        ) : (
          <OptionalField label="Add a title" filled={Boolean(values.title)}>
            <Field label="Title" hint="Left empty, it's the first line." error={errors.title}>
              {(field) => (
                <Input
                  {...field}
                  autoFocus={!values.title}
                  maxLength={TITLE_MAX}
                  value={values.title}
                  disabled={pending}
                  onChange={(event) => change({ title: event.target.value })}
                />
              )}
            </Field>
          </OptionalField>
        )}
      </div>
    </DialogPanel>
  );
}
