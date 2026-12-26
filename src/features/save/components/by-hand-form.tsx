"use client";

import { useState } from "react";
import { textLinkClasses } from "@/components/ui/button";
import { DialogPanel } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { TITLE_MAX } from "@/features/library/schema";
import { createMediaItem } from "@/features/library/tracker-actions";
import type { LookupType } from "@/features/lookup/types";
import { callSave } from "@/lib/call-action";
import { FIND_KINDS } from "../kinds";
import { SaveFooter } from "./form-parts";

/** A film, show, book, game or recipe nobody lists: its title now, the rest on its page. */
export function ByHandForm({
  type,
  name,
  onBack,
  onClose,
  onLink,
  onCreated,
}: {
  type: LookupType;
  name: string;
  onBack: () => void;
  onClose: () => void;
  onLink: () => void;
  onCreated: (id: string, title: string) => void;
}) {
  const { noun } = FIND_KINDS[type];
  const [title, setTitle] = useState(name);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function save() {
    if (pending) return;
    if (!title.trim()) {
      setError("Give it a title.");
      return;
    }
    setPending(true);
    setError(undefined);
    const result = await callSave(() => createMediaItem(type, title));
    setPending(false);
    if (result.ok) onCreated(result.id, title.trim());
    else setError(result.error);
  }

  return (
    <DialogPanel
      title={`Add a ${noun} yourself`}
      onBack={onBack}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      footer={<SaveFooter label="Add and fill in details" pending={pending} onCancel={onClose} />}
    >
      <Field
        label="Title"
        hint={
          type === "recipe"
            ? "Next you can add its ingredients, steps and a photo."
            : "Next you can add its cover and details."
        }
        error={error}
      >
        {(field) => (
          <Input
            {...field}
            autoFocus
            value={title}
            maxLength={TITLE_MAX}
            autoComplete="off"
            disabled={pending}
            onChange={(event) => setTitle(event.target.value)}
          />
        )}
      </Field>
      {type === "recipe" ? (
        <p className="mt-4 text-sm text-ink-muted">
          Is it on a website?{" "}
          <button type="button" className={textLinkClasses} onClick={onLink}>
            Save its link
          </button>{" "}
          instead, and the ingredients and steps are read for you.
        </p>
      ) : null}
    </DialogPanel>
  );
}
