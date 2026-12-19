"use client";

import { Link2 } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { z } from "zod";
import { usePreviewNotice } from "@/components/feedback/use-preview-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useLibrarySession } from "./library-session";

const SaveDialogContext = createContext<(() => void) | null>(null);

/** Lets any component open the global "Save anything" dialog. */
export function useSaveDialog() {
  const open = useContext(SaveDialogContext);
  if (!open) throw new Error("useSaveDialog must be used inside <SaveDialogProvider>");
  return open;
}

export function SaveDialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const openDialog = useCallback(() => setOpen(true), []);
  const value = useMemo(() => openDialog, [openDialog]);

  return (
    <SaveDialogContext.Provider value={value}>
      {children}
      <SaveDialog open={open} onClose={() => setOpen(false)} />
    </SaveDialogContext.Provider>
  );
}

const linkSchema = z.url({
  protocol: /^https?$/,
  message: "Enter a full link starting with http:// or https://",
});

function SaveDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const notify = usePreviewNotice();
  const { completeStep } = useLibrarySession();
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();

  const reset = () => {
    setUrl("");
    setNote("");
    setError(undefined);
  };

  const close = () => {
    reset();
    onClose();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!url.trim() && !note.trim()) {
      setError("Paste a link or write a note to save.");
      return;
    }
    if (url.trim()) {
      const result = linkSchema.safeParse(url.trim());
      if (!result.success) {
        setError(result.error.issues[0]?.message);
        return;
      }
    }
    close();
    completeStep("save-link");
    notify("Saving");
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Save anything"
      description="Paste a link to a recipe, place, film, book or article, or just write a note. Your saves are private by default."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button variant="accent" type="submit" form="save-anything-form">
            Save to library
          </Button>
        </>
      }
    >
      <form id="save-anything-form" onSubmit={onSubmit} className="grid gap-5" noValidate>
        <Field label="Link" error={error} hint="We'll fetch the title, image and details for you.">
          {(field) => (
            <div className="relative">
              <Link2
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-subtle"
                aria-hidden
              />
              <Input
                {...field}
                type="url"
                inputMode="url"
                placeholder="https://"
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  setError(undefined);
                }}
                className="pl-10"
                data-autofocus
              />
            </div>
          )}
        </Field>
        <Field label="Note" hint="Optional. Only you can see this.">
          {(field) => (
            <Textarea
              {...field}
              rows={3}
              placeholder="Why did you save this?"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
        <p className="flex items-center gap-2 text-xs text-ink-muted">
          <Badge tone="accent">Preview</Badge>
          Saving connects to your library in an upcoming stage.
        </p>
      </form>
    </Dialog>
  );
}
