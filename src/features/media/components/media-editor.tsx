"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DialogPanel, DialogSurface } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import type { FieldErrors } from "@/features/auth/schemas";
import { itemDetails } from "@/features/library/details";
import { itemHref } from "@/features/library/item-href";
import { itemTypeMeta } from "@/features/library/item-types";
import { updateMedia } from "@/features/library/tracker-actions";
import {
  GAME_PLATFORMS,
  MEDIA_TYPES,
  PLATFORM_MAX,
  PLATFORM_NAME_MAX,
  type MediaEditInput,
  type MediaType,
} from "@/features/library/tracker-schema";
import type { LibraryItem } from "@/features/library/types";
import { callSave } from "@/lib/call-action";
import { unchangedFields } from "@/lib/unchanged";
import { MEDIA_CONFIG } from "../config";

/** Text fields per kind, after title and synopsis. */
const FIELDS: Record<
  MediaType,
  { key: string; label: string; placeholder?: string; numeric?: boolean; wide?: boolean }[]
> = {
  movie: [
    { key: "year", label: "Release year", placeholder: "2024", numeric: true },
    { key: "runtime", label: "Runtime", placeholder: "2h 46m" },
    { key: "genre", label: "Genre", placeholder: "Science fiction, Drama" },
    { key: "director", label: "Director" },
    { key: "cast", label: "Cast", wide: true },
  ],
  tv_show: [
    { key: "year", label: "First aired", placeholder: "2019", numeric: true },
    { key: "seasons", label: "Seasons", placeholder: "3", numeric: true },
    { key: "genre", label: "Genre", placeholder: "Comedy, Drama" },
    { key: "creator", label: "Created by" },
    { key: "cast", label: "Cast", wide: true },
  ],
  book: [
    { key: "author", label: "Author" },
    { key: "genre", label: "Genre", placeholder: "Literary fiction" },
    { key: "publisher", label: "Publisher" },
    { key: "year", label: "Published", placeholder: "1969", numeric: true },
    { key: "pages", label: "Pages", placeholder: "320", numeric: true },
    { key: "isbn", label: "ISBN", placeholder: "978…" },
  ],
  game: [
    { key: "genre", label: "Genre", placeholder: "RPG, Adventure" },
    { key: "developer", label: "Developer" },
    { key: "year", label: "Released", placeholder: "2023", numeric: true },
  ],
};

/** Edit a film, show, book or game: its details, your notes, and what kind it is. */
export function MediaEditor({
  item,
  type: initialType,
  onClose,
}: {
  item: LibraryItem;
  type: MediaType;
  onClose: () => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState<MediaType>(initialType);
  const [opened] = useState<Record<string, string>>(() => {
    // Read every media field, so switching kind keeps what applies.
    const raw = (item.metadata.details ?? {}) as Record<string, unknown>;
    const details = { ...raw, ...itemDetails(item) };
    const out: Record<string, string> = {
      title: item.title,
      description: item.description ?? "",
      notes: item.notes ?? "",
    };
    for (const fields of Object.values(FIELDS)) {
      for (const { key } of fields) {
        out[key] = typeof details[key] === "string" ? (details[key] as string) : "";
      }
    }
    return out;
  });
  const [values, setValues] = useState(opened);
  const [platforms, setPlatforms] = useState<string[]>(() => {
    const raw = itemDetails(item).platform;
    return typeof raw === "string"
      ? raw
          .split(",")
          .map((p) => p.trim())
          .filter(Boolean)
      : [];
  });
  const [openedPlatforms] = useState(platforms);
  const [otherPlatform, setOtherPlatform] = useState("");

  const set = (name: string) => (value: string) =>
    setValues((current) => ({ ...current, [name]: value }));

  function addPlatform(name: string) {
    const clean = name.replace(/\s+/g, " ").trim();
    if (!clean || platforms.some((p) => p.toLowerCase() === clean.toLowerCase())) return;
    setPlatforms((current) => [...current, clean].slice(0, PLATFORM_MAX));
  }

  function submit() {
    setErrors({});
    setError(null);
    const pick = (keys: string[]) => Object.fromEntries(keys.map((key) => [key, values[key]]));
    const base = pick(["title", "description", "notes"]);
    const fields = pick(FIELDS[type].map((field) => field.key));
    const input = (
      type === "game" ? { type, ...base, ...fields, platforms } : { type, ...base, ...fields }
    ) as MediaEditInput;
    const kept = [
      ...unchangedFields(opened, values),
      ...unchangedFields(
        { type: initialType as string, platform: openedPlatforms },
        { type, platform: platforms },
      ),
    ];
    startTransition(async () => {
      const result = await callSave(() => updateMedia(item.id, input, kept));
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        setError(result.error);
        return;
      }
      toast({
        title:
          type === initialType
            ? `${itemTypeMeta[type].label} saved`
            : `Moved to ${MEDIA_CONFIG[type].section}`,
        tone: "success",
      });
      onClose();
      if (type !== initialType) {
        router.replace(itemHref(type, item.id));
      }
    });
  }

  const textField = ({ key, label, placeholder, numeric }: (typeof FIELDS)[MediaType][number]) => (
    <Field key={key} label={label} error={errors[key]}>
      {(props) => (
        <Input
          {...props}
          value={values[key] ?? ""}
          placeholder={placeholder}
          inputMode={numeric ? "numeric" : undefined}
          autoComplete="off"
          onChange={(event) => set(key)(event.target.value)}
        />
      )}
    </Field>
  );

  const noun = MEDIA_CONFIG[type].noun;
  const platformError = Object.entries(errors).find(([key]) => key.startsWith("platforms"))?.[1];

  const known: readonly string[] = GAME_PLATFORMS;
  const addOther = () => {
    addPlatform(otherPlatform);
    setOtherPlatform("");
  };

  return (
    <DialogSurface open onClose={onClose} size="lg">
      <DialogPanel
        title={`Edit ${MEDIA_CONFIG[initialType].noun}`}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : `Save ${noun}`}
            </Button>
          </>
        }
      >
        <div className="grid gap-5">
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field label="Title" error={errors.title}>
            {(props) => (
              <Input
                {...props}
                value={values.title}
                autoComplete="off"
                onChange={(event) => set("title")(event.target.value)}
              />
            )}
          </Field>
          <Field
            label={type === "book" || type === "game" ? "Description" : "Synopsis"}
            error={errors.description}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                value={values.description}
                onChange={(event) => set("description")(event.target.value)}
              />
            )}
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            {FIELDS[type].map((field) =>
              field.wide ? (
                <div key={field.key} className="sm:col-span-2">
                  {textField(field)}
                </div>
              ) : (
                textField(field)
              ),
            )}
          </div>

          {type === "game" ? (
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-ink">Platforms</legend>
              <div className="flex flex-wrap gap-1.5">
                {[...known, ...platforms.filter((name) => !known.includes(name))].map((name) => {
                  const active = platforms.includes(name);
                  return (
                    <Chip
                      key={name}
                      active={active}
                      onClick={() =>
                        active
                          ? setPlatforms((current) => current.filter((one) => one !== name))
                          : addPlatform(name)
                      }
                    >
                      {name}
                      {active && !known.includes(name) ? <X aria-hidden /> : null}
                    </Chip>
                  );
                })}
              </div>
              <div className="mt-3 flex gap-2 sm:max-w-sm">
                <Input
                  aria-label="Another platform"
                  value={otherPlatform}
                  maxLength={PLATFORM_NAME_MAX}
                  placeholder="Another platform"
                  autoComplete="off"
                  onChange={(event) => setOtherPlatform(event.target.value.replace(/,/g, ""))}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                    // Adds it instead of saving halfway.
                    event.preventDefault();
                    addOther();
                  }}
                />
                <Button
                  variant="secondary"
                  className="h-10 pointer-coarse:h-11"
                  disabled={!otherPlatform.trim() || platforms.length >= PLATFORM_MAX}
                  onClick={addOther}
                >
                  Add
                </Button>
              </div>
              {platformError ? <p className="mt-1.5 text-xs text-danger">{platformError}</p> : null}
            </fieldset>
          ) : null}

          <Field label="Private notes" hint="Only you can see these." error={errors.notes}>
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                value={values.notes}
                placeholder={MEDIA_CONFIG[type].notesPlaceholder}
                onChange={(event) => set("notes")(event.target.value)}
              />
            )}
          </Field>

          <div className="border-t border-line pt-5">
            <Field
              label="Kind"
              hint="Saved as the wrong kind? Change it here. What still fits is kept."
              className="sm:max-w-xs"
            >
              {(props) => (
                <Select
                  {...props}
                  value={type}
                  onChange={(event) => setType(event.target.value as MediaType)}
                >
                  {MEDIA_TYPES.map((option) => (
                    <option key={option} value={option}>
                      {itemTypeMeta[option].label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        </div>
      </DialogPanel>
    </DialogSurface>
  );
}
