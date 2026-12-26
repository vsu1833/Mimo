"use client";

import { Lock, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import { NOTES_MAX } from "@/features/library/schema";

/** Cancel and the one thing to do, with what went wrong beside them. */
export function SaveFooter({
  label,
  pending,
  pendingLabel = "Saving…",
  disabled = false,
  ready = false,
  error,
  onCancel,
  children,
}: {
  label: string;
  pending: boolean;
  pendingLabel?: string;
  disabled?: boolean;
  /** There's nothing to fill in first: Enter saves it straight away. */
  ready?: boolean;
  error?: string;
  onCancel: () => void;
  /** Shown instead of the reassurance that saves are private. */
  children?: ReactNode;
}) {
  return (
    <>
      <div className="mr-auto min-w-0 text-[0.8125rem] max-sm:basis-full max-sm:empty:hidden sm:flex-1">
        {error ? (
          <p role="alert" className="text-danger">
            {error}
          </p>
        ) : (
          (children ?? (
            <p className="flex items-center gap-1.5 text-ink-muted max-sm:hidden">
              <Lock className="size-3.5 shrink-0" aria-hidden />
              Only you can see what you save.
            </p>
          ))
        )}
      </div>
      <Button variant="secondary" onClick={onCancel}>
        Cancel
      </Button>
      {/* Not disabled while saving: it would lose the focus, and with it the place for a retry. */}
      <Button
        type="submit"
        autoFocus={ready}
        data-autofocus={ready || undefined}
        disabled={disabled}
        aria-disabled={pending}
        aria-busy={pending}
      >
        {pending ? pendingLabel : label}
      </Button>
    </>
  );
}

/** Something optional, out of the way until it's wanted. */
export function OptionalField({
  label,
  filled,
  children,
}: {
  label: string;
  /** Already has something in it, so it's shown. */
  filled: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(filled);
  if (open || filled) return children;
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="-ml-2 inline-flex h-9 items-center gap-1.5 justify-self-start rounded-control px-2 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
    >
      <Plus className="size-4" aria-hidden />
      {label}
    </button>
  );
}

/** Why it was saved, for the person's own eyes. */
export function NoteField({
  value,
  onChange,
  disabled,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
}) {
  return (
    <OptionalField label="Add a private note" filled={Boolean(value)}>
      <Field label="Private note" hint="Only you can see this." error={error}>
        {(field) => (
          <Textarea
            {...field}
            rows={2}
            autoFocus={!value}
            maxLength={NOTES_MAX}
            placeholder="Why are you saving this?"
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
      </Field>
    </OptionalField>
  );
}

/** Brings the first field that needs attention into view, once it's drawn. */
export function revealFirstError() {
  requestAnimationFrame(() => {
    const field = document.querySelector<HTMLElement>(
      'dialog[open] [aria-invalid="true"], dialog[open] [role="alert"]',
    );
    field?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (field?.matches("input, textarea, select")) field.focus({ preventScroll: true });
  });
}
