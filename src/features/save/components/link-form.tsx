"use client";

import type { Route } from "next";
import Image from "next/image";
import { useEffect, useState } from "react";
import { textLinkClasses } from "@/components/ui/button";
import { Day } from "@/components/ui/day";
import { DialogPanel } from "@/components/ui/dialog";
import { controlClasses, Field, Input, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ITEM_TYPES, itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { canonicalizeUrl, describeLink, parseLink, URL_MAX } from "@/features/library/links";
import { itemHref } from "@/features/library/item-href";
import { saveLink, type SaveResult } from "@/features/library/save-actions";
import { TEXT_MAX, TITLE_MAX } from "@/features/library/schema";
import { callSave } from "@/lib/call-action";
import { postJson } from "@/lib/own-api";
import { cn } from "@/lib/utils";
import { typedOr, useDraft } from "../drafts";
import type { LinkPreview } from "../types";
import { NoteField, OptionalField, revealFirstError, SaveFooter } from "./form-parts";

/** No title of one's own yet; an empty one means the suggestion was taken out. */
const EMPTY = {
  url: "",
  title: undefined as string | undefined,
  type: "",
  description: "",
  notes: "",
};
type Duplicate = Extract<SaveResult, { duplicate: unknown }>["duplicate"];

const TYPES = ITEM_TYPES.filter((type) => type !== "note" && type !== "quote");

/** What each link's page said, so coming back to one doesn't read it again. */
const previews = new Map<string, LinkPreview>();

/** What the page says about itself: undefined while it's being read, null if nothing. */
function usePreview(url: string | null) {
  const [read, setRead] = useState<{ url: string; preview: LinkPreview | null } | null>(null);
  useEffect(() => {
    if (!url || previews.has(url)) return;
    const reading = new AbortController();
    // A link being typed changes with every letter.
    const timer = setTimeout(async () => {
      const preview = await postJson<{ preview: LinkPreview }>(
        "/api/library/preview",
        { url },
        AbortSignal.any([reading.signal, AbortSignal.timeout(15_000)]),
      ).then(
        (answer) => answer.preview,
        () => null,
      );
      if (reading.signal.aborted) return;
      if (preview) previews.set(url, preview);
      setRead({ url, preview });
    }, 250);
    return () => {
      clearTimeout(timer);
      reading.abort();
    };
  }, [url]);
  if (!url) return null;
  return previews.get(url) ?? (read?.url === url ? read.preview : undefined);
}

/** Any link: what its page says is shown before saving, and can be changed. */
export function LinkForm({
  start = "",
  name,
  onBack,
  onClose,
  onSaved,
  onView,
}: {
  start?: string;
  /** What the app it comes from calls it, for a page that won't say. */
  name?: string;
  onBack: () => void;
  onClose: () => void;
  onSaved: (saved: { id: string; title: string; type: ItemType }) => void;
  onView: (href: Route) => void;
}) {
  const draft = useDraft(start ? `link:${start}` : "link", { ...EMPTY, url: start });
  const { values } = draft;
  const [errors, setErrors] = useState<Partial<Record<keyof typeof EMPTY, string>>>({});
  const [error, setError] = useState<string>();
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const [pending, setPending] = useState(false);

  const parsed = values.url.trim() ? parseLink(values.url) : null;
  const canonical = parsed?.ok ? canonicalizeUrl(parsed.url) : null;
  const guess = canonical ? describeLink(canonical) : null;
  const preview = usePreview(canonical);
  const reading = preview === undefined;

  const named = values.url === start ? name : undefined;
  const suggestedTitle =
    preview?.title?.slice(0, TITLE_MAX) || named || guess?.suggestedTitle || "";
  const title = values.title?.trim() || suggestedTitle;
  const suggested = preview?.type ?? guess?.suggestedType ?? "article";
  const type = (values.type || suggested) as ItemType;

  const change = (next: Partial<typeof EMPTY>) => {
    draft.set(next);
    setErrors({});
    setError(undefined);
    if ("url" in next) setDuplicate(null);
  };

  /** `again` saves another copy of a link that's there already. */
  async function save(again = false) {
    if (pending) return;
    if (!parsed?.ok) {
      setErrors({ url: parsed ? parsed.error : "Paste a link to save." });
      revealFirstError();
      return;
    }
    setPending(true);
    setErrors({});
    setError(undefined);
    const result = await callSave(() =>
      saveLink({
        url: values.url,
        type,
        title: title || parsed.url,
        description: values.description,
        notes: values.notes,
        allowDuplicate: again,
        titleEdited: Boolean(values.title?.trim()),
        typeEdited: Boolean(values.type),
      }),
    );
    setPending(false);
    if (result.ok) {
      draft.forget();
      onSaved({ id: result.id, title: title || parsed.url, type });
    } else if ("duplicate" in result) {
      setDuplicate(result.duplicate);
    } else {
      setErrors(result.fieldErrors ?? {});
      setError(result.error);
      if (result.fieldErrors) revealFirstError();
    }
  }

  return (
    <DialogPanel
      title="Save a link"
      onBack={onBack}
      onSubmit={(event) => {
        event.preventDefault();
        if (duplicate) onView(itemHref(duplicate.type, duplicate.id));
        else void save();
      }}
      footer={
        <SaveFooter
          label={duplicate ? "View it" : "Save link"}
          ready={Boolean(start)}
          pending={pending}
          error={error}
          onCancel={onClose}
        >
          {duplicate ? (
            <p role="status" className="text-ink">
              You saved this on <Day at={duplicate.createdAt} />
              {duplicate.archived ? " (it's in Archive)" : ""}.{" "}
              <button
                type="button"
                className={textLinkClasses}
                disabled={pending}
                onClick={() => void save(true)}
              >
                Save another copy
              </button>
            </p>
          ) : undefined}
        </SaveFooter>
      }
    >
      <div className="grid gap-4">
        <Field label="Link" error={errors.url}>
          {(field) => (
            <Input
              {...field}
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              autoFocus={!start}
              data-autofocus={!start || undefined}
              placeholder="https://"
              maxLength={URL_MAX + 100}
              value={values.url}
              disabled={pending}
              onChange={(event) => change({ url: event.target.value })}
              onBlur={() => {
                if (parsed && !parsed.ok) setErrors({ url: parsed.error });
              }}
            />
          )}
        </Field>

        {canonical ? (
          <Preview preview={preview} title={title} source={guess?.source ?? ""} type={type} />
        ) : null}

        {canonical ? (
          <>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
              <Field label="Title" error={errors.title}>
                {(field) => (
                  <Input
                    {...field}
                    maxLength={TITLE_MAX}
                    placeholder={reading ? "Reading the page…" : suggestedTitle || "What is it?"}
                    value={typedOr(values.title, reading ? (named ?? "") : suggestedTitle)}
                    disabled={pending}
                    onChange={(event) => change({ title: event.target.value })}
                  />
                )}
              </Field>
              <Field label="Type" error={errors.type}>
                {(field) => (
                  <select
                    {...field}
                    value={type}
                    disabled={pending}
                    onChange={(event) => change({ type: event.target.value })}
                    className={cn(controlClasses, "h-10 pointer-coarse:h-11")}
                  >
                    {TYPES.map((option) => (
                      <option key={option} value={option}>
                        {itemTypeMeta[option].label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
            <div className="grid gap-2">
              <OptionalField label="Add a description" filled={Boolean(values.description)}>
                <Field label="Description" error={errors.description}>
                  {(field) => (
                    <Textarea
                      {...field}
                      rows={2}
                      autoFocus={!values.description}
                      maxLength={TEXT_MAX}
                      placeholder="What is it?"
                      value={values.description}
                      disabled={pending}
                      onChange={(event) => change({ description: event.target.value })}
                    />
                  )}
                </Field>
              </OptionalField>
              <NoteField
                value={values.notes}
                onChange={(notes) => change({ notes })}
                disabled={pending}
                error={errors.notes}
              />
            </div>
          </>
        ) : (
          <p className="text-sm text-ink-muted">
            An article, a video, a recipe, a post from Instagram, TikTok, Reddit or X: anything with
            an address.
          </p>
        )}
      </div>
    </DialogPanel>
  );
}

function Preview({
  preview,
  title,
  source,
  type,
}: {
  preview: LinkPreview | null | undefined;
  title: string;
  source: string;
  type: ItemType;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const { icon: Icon, label } = itemTypeMeta[type];
  const image = preview?.imageUrl && broken !== preview.imageUrl ? preview.imageUrl : null;
  return (
    <div
      aria-label="Preview"
      aria-busy={preview === undefined}
      role="group"
      className="flex items-center gap-3.5 rounded-card border border-line p-2.5"
    >
      <span className="relative flex h-18 w-24 shrink-0 items-center justify-center overflow-hidden rounded-control bg-surface-muted text-ink-subtle">
        {preview === undefined ? (
          <Skeleton className="absolute inset-0 rounded-none bg-surface-sunken" />
        ) : image ? (
          <Image
            src={image}
            alt=""
            fill
            unoptimized
            referrerPolicy="no-referrer"
            sizes="6rem"
            className="object-cover"
            onError={() => setBroken(image)}
          />
        ) : (
          <Icon className="size-5" strokeWidth={1.75} aria-hidden />
        )}
      </span>
      <span className="min-w-0 flex-1">
        {preview === undefined ? (
          <span className="grid gap-2" role="status" aria-label="Reading the page">
            <Skeleton className="h-3.5 w-4/5" />
            <Skeleton className="h-3 w-2/5" />
          </span>
        ) : (
          <>
            <span className="line-clamp-2 text-sm font-medium break-words text-ink">
              {title || source}
            </span>
            <span className="mt-0.5 block truncate text-[0.8125rem] text-ink-muted">
              {label} · {preview?.source ?? source}
            </span>
            {preview?.title || preview?.imageUrl ? null : (
              <span className="mt-0.5 block text-xs text-ink-subtle">
                The page didn&apos;t say much about itself. It can still be saved.
              </span>
            )}
          </>
        )}
      </span>
    </div>
  );
}
