"use client";

import { Check, Copy, Globe, ImagePlus, Link2, Lock } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactElement,
  type ReactNode,
} from "react";
import { SettingRow } from "@/components/layout/form-section";
import { Button, buttonClasses, textLinkClasses } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DialogPanel } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { RatingInput } from "@/components/ui/rating";
import { useToast } from "@/components/ui/toast";
import type { FieldErrors } from "@/features/auth/schemas";
import { isLibraryType, statusLabel } from "@/features/library/item-types";
import { COVER_MAX, readImage, uploadToPath } from "@/features/library/upload";
import { REVIEW_MAX } from "@/features/reviews/schema";
import { callAction, unreachable, whyUnanswered } from "@/lib/call-action";
import { RATING_MAX } from "@/lib/rating";
import { cn } from "@/lib/utils";
import {
  loadPublishDraft,
  newPublicationMediaPath,
  publishItem,
  setPublicationMedia,
  setPublicationStatus,
  updatePublication,
  type PublishDraft,
} from "../actions";
import {
  choicesToInput,
  initialChoices,
  previewRecommendation,
  type CoverChoice,
  type PublishChoices,
} from "../source";
import { PUBLICATION_MEDIA_BUCKET } from "../storage";
import { recommendationPath } from "../types";
import { recommendationUrl, useShareLink } from "../use-share-link";
import { RecommendationCard } from "./recommendation-card";

// Brings the map with it, so it's only loaded when someone opens it.
const LocationPanel = dynamic(() => import("./location-panel").then((m) => m.LocationPanel));

/** What to share: a saved item, or a post there is already. */
export type PublishTarget = { itemId: string } | { publicationId: string };

type Draft = Extract<PublishDraft, { ok: true }>;
type Published = { id: string; warning?: string };

export const SHARE_TITLE = "Share with Community";

/** The steps in the dialog: choosing what to share, that it's done, and a place's location. */
export function PublishSteps({
  target,
  onClose,
  waiting,
}: {
  target: PublishTarget;
  onClose: () => void;
  waiting: ReactElement;
}) {
  const [draft, setDraft] = useState<PublishDraft | null>(null);
  const [version, setVersion] = useState(0);
  const [published, setPublished] = useState<Published | null>(null);
  /** The place whose map location is being reviewed, over the form. */
  const [locating, setLocating] = useState<string | null>(null);
  const itemId = "itemId" in target ? target.itemId : undefined;
  const publicationId = "publicationId" in target ? target.publicationId : undefined;

  useEffect(() => {
    let live = true;
    loadPublishDraft({ itemId, publicationId })
      .then((result) => {
        if (live) setDraft(result);
      })
      .catch((error: unknown) => {
        if (live) setDraft({ ok: false, error: whyUnanswered(error) });
      });
    return () => {
      live = false;
    };
  }, [itemId, publicationId, version]);

  if (!draft) return waiting;
  if (!draft.ok) {
    return (
      <DialogPanel
        title={SHARE_TITLE}
        footer={
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        }
      >
        <Notice tone="error">{draft.error}</Notice>
      </DialogPanel>
    );
  }
  const isPlace = (draft.publication?.type ?? draft.source.type) === "place";
  return (
    <>
      {locating ? (
        <LocationPanel
          publicationId={locating}
          onDone={() => setLocating(null)}
          onBack={() => setLocating(null)}
          onClose={onClose}
        />
      ) : null}
      {published ? (
        <Done
          published={published}
          hidden={Boolean(locating)}
          onLocate={isPlace ? () => setLocating(published.id) : undefined}
          onClose={onClose}
        />
      ) : (
        // Kept while the location is open, so nothing typed is lost.
        <PublishForm
          key={draft.publication?.updatedAt ?? "new"}
          draft={draft}
          hidden={Boolean(locating)}
          onClose={onClose}
          onReload={() => setVersion((value) => value + 1)}
          onPublished={setPublished}
          onLocate={
            draft.publication && isPlace ? () => setLocating(draft.publication!.id) : undefined
          }
        />
      )}
    </>
  );
}

function Done({
  published,
  hidden,
  onLocate,
  onClose,
}: {
  published: Published;
  hidden: boolean;
  onLocate?: () => void;
  onClose: () => void;
}) {
  const { copy } = useShareLink();
  return (
    <DialogPanel
      title="Shared with Community"
      description="Everyone can see it now, and it's on your profile. What you saved stays private."
      hidden={hidden}
      footer={
        <>
          <Link
            href={recommendationPath(published.id)}
            className={buttonClasses({ variant: "secondary" })}
          >
            View post
          </Link>
          <Button onClick={onClose}>Done</Button>
        </>
      }
    >
      <div className="grid gap-5">
        {published.warning ? <Notice>{published.warning}</Notice> : null}
        <Field label="Link">
          {(props) => (
            <div className="flex gap-2">
              <Input
                {...props}
                readOnly
                value={recommendationUrl(published.id)}
                onFocus={(event) => event.target.select()}
              />
              <Button variant="secondary" className="h-10" onClick={() => copy(published.id)}>
                <Copy aria-hidden />
                Copy
              </Button>
            </div>
          )}
        </Field>
        {onLocate ? <LocationRow onOpen={onLocate} /> : null}
      </div>
    </DialogPanel>
  );
}

/** Places only: their map location is a separate choice, off by default. */
function LocationRow({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="border-t border-line pt-4">
      <SettingRow
        label="Map location"
        detail="Private unless you share it. Needed to pin this place on public maps."
      >
        <Button variant="secondary" size="sm" onClick={onOpen}>
          Review
        </Button>
      </SettingRow>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  hint,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3 py-2.5">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className={cn(
            "mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-[0.3125rem] border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink",
            checked ? "border-ink bg-ink text-canvas" : "border-line-strong bg-surface",
          )}
        >
          {checked ? <Check className="size-3" strokeWidth={3} /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-ink">{label}</span>
          {hint ? (
            <span className="mt-0.5 block text-[0.8125rem] break-words text-ink-muted">{hint}</span>
          ) : null}
        </span>
      </label>
      {checked && children ? <div className="pb-3 pl-7.5">{children}</div> : null}
    </div>
  );
}

function detailText(value: string | string[]) {
  return Array.isArray(value)
    ? `${value.length} ${value.length === 1 ? "entry" : "entries"}: ${value.slice(0, 3).join(", ")}${value.length > 3 ? "…" : ""}`
    : value;
}

function PublishForm({
  draft,
  hidden,
  onClose,
  onReload,
  onPublished,
  onLocate,
}: {
  draft: Draft;
  hidden: boolean;
  onClose: () => void;
  onReload: () => void;
  onPublished: (published: Published) => void;
  /** Opens the map location of a published place. */
  onLocate?: () => void;
}) {
  const { source, publication, author } = draft;
  const toast = useToast();
  const [choices, setChoices] = useState<PublishChoices>(() => initialChoices(source, publication));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const set = <K extends keyof PublishChoices>(key: K, value: PublishChoices[K]) =>
    setChoices((current) => ({ ...current, [key]: value }));
  const isQuote = source.type === "quote";
  const editing = Boolean(publication);
  // Shared once and taken back: it can be shared again from here.
  const takenBack = publication?.status === "unpublished";
  const preview = previewRecommendation(source, choices, author, publication);

  function submit(share = true) {
    setFormError(null);
    setErrors({});
    const input = choicesToInput({
      ...choices,
      includeDescription: isQuote || choices.includeDescription,
    });
    startTransition(async () => {
      try {
        const result = publication
          ? await updatePublication(publication.id, input)
          : source.itemId
            ? await publishItem(source.itemId, input)
            : null;
        if (!result) return;
        if (!result.ok) {
          setFormError(result.error);
          setErrors(result.fieldErrors ?? {});
          return;
        }
        if (publication && takenBack && share) {
          const again = await setPublicationStatus(publication.id, "published");
          if (!again.ok) setFormError(again.error);
          else onPublished({ id: publication.id, warning: result.warning });
          return;
        }
        if (publication) {
          toast({
            title: takenBack ? "Saved, not shared" : "Post updated",
            description: result.warning,
            tone: result.warning ? "info" : "success",
          });
          onClose();
          return;
        }
        onPublished({ id: result.id, warning: result.warning });
      } catch (error) {
        setFormError(unreachable(error).error);
      }
    });
  }

  async function uploadImage(file: File) {
    if (!publication) return;
    if (
      !/^image\/(jpeg|png|webp|gif|heic|heif|avif)$/.test(file.type) ||
      file.size > 20 * 1024 * 1024
    ) {
      toast({
        title: "That image can't be used",
        description: "Choose a JPEG, PNG or WebP photo under 20 MB.",
        tone: "error",
      });
      return;
    }
    setUploading(true);
    try {
      // Re-encoded in the browser, which also drops camera data such as location.
      const image = await readImage(file, COVER_MAX);
      if (!image?.thumbnail) throw new Error("This image couldn't be read. Try a JPEG or PNG.");
      const ext = image.thumbnail.type === "image/webp" ? "webp" : "jpg";
      const target = await callAction(() => newPublicationMediaPath(publication.id, ext));
      if (!target.ok) throw new Error(target.error);
      await uploadToPath(target.path, image.thumbnail, undefined, PUBLICATION_MEDIA_BUCKET);
      const result = await callAction(() =>
        setPublicationMedia(publication.id, target.path, {
          width: image.width,
          height: image.height,
        }),
      );
      if (!result.ok) throw new Error(result.error);
      toast({ title: "Image updated", tone: "success" });
      onReload();
    } catch (error) {
      toast({
        title: "Couldn't change the image",
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const coverOptions: { value: CoverChoice; label: string }[] = [
    ...(publication?.cover ? [{ value: "keep" as const, label: "Current picture" }] : []),
    ...(source.itemCover ? [{ value: "item" as const, label: "The one you saved" }] : []),
    { value: "none", label: "None" },
  ];

  return (
    <DialogPanel
      title={editing && !takenBack ? "Edit your post" : SHARE_TITLE}
      description="Only what you see here becomes public. What you saved stays private."
      hidden={hidden}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          {takenBack ? (
            <Button
              variant="secondary"
              onClick={() => submit(false)}
              disabled={pending || uploading}
            >
              Save without sharing
            </Button>
          ) : null}
          <Button type="submit" disabled={pending || uploading}>
            {editing && !takenBack ? null : <Globe aria-hidden />}
            {editing && !takenBack
              ? pending
                ? "Saving…"
                : "Save changes"
              : pending
                ? "Sharing…"
                : "Share"}
          </Button>
        </>
      }
    >
      <div className="grid gap-x-8 gap-y-6 sm:grid-cols-[minmax(0,1fr)_13rem]">
        <section aria-label="Public preview" className="order-last">
          <div className="sm:sticky sm:top-0">
            <p className="mb-2 text-sm font-medium text-ink">Preview</p>
            <div className="w-full max-w-52">
              <RecommendationCard recommendation={preview} showAuthor />
            </div>
          </div>
        </section>

        <div className="grid min-w-0 content-start gap-5">
          {formError ? <Notice tone="error">{formError}</Notice> : null}
          <Field label="Title" error={errors.title}>
            {(props) => (
              <Input
                {...props}
                value={choices.title}
                maxLength={300}
                onChange={(event) => set("title", event.target.value)}
              />
            )}
          </Field>

          <Field
            label={isLibraryType(source.type) ? "Your review" : "What you think of it"}
            error={errors.caption}
            hint={
              choices.caption.length > REVIEW_MAX - 200
                ? `${choices.caption.length} of ${REVIEW_MAX} characters`
                : source.itemId
                  ? "Written once: it's kept with what you saved, and shown here."
                  : undefined
            }
          >
            {(props) => (
              <Textarea
                {...props}
                data-autofocus
                rows={4}
                maxLength={REVIEW_MAX}
                placeholder="In your own words (optional)"
                value={choices.caption}
                onChange={(event) => set("caption", event.target.value)}
              />
            )}
          </Field>

          <div className="grid gap-2">
            <div className="flex items-baseline gap-3">
              <p className="text-sm font-medium text-ink">Your rating</p>
              {choices.rating ? (
                <button
                  type="button"
                  className={cn(textLinkClasses, "text-[0.8125rem]")}
                  onClick={() => set("rating", null)}
                >
                  Remove
                </button>
              ) : null}
            </div>
            <RatingInput value={choices.rating} onChange={(value) => set("rating", value)} />
          </div>

          <div>
            {isQuote && !source.link && !source.details.length ? null : (
              <p className="mb-1 text-sm font-medium text-ink">
                {isQuote ? "Quote and details" : "What others see with it"}
              </p>
            )}
            <div className="divide-y divide-line">
              {choices.rating ? (
                <Toggle
                  checked={choices.showRating}
                  onChange={(value) => set("showRating", value)}
                  label="Your rating"
                  hint={`${choices.rating}/${RATING_MAX}`}
                />
              ) : null}
              {source.experience ? (
                <Toggle
                  checked={choices.showExperience}
                  onChange={(value) => set("showExperience", value)}
                  label="How far you are with it"
                  hint={statusLabel(source.type, source.experience)}
                />
              ) : null}
              {isQuote ? (
                <Field label="Quote" error={errors.description}>
                  {(props) => (
                    <Textarea
                      {...props}
                      rows={3}
                      maxLength={5000}
                      value={choices.description}
                      onChange={(event) => set("description", event.target.value)}
                    />
                  )}
                </Field>
              ) : source.description || publication?.description ? (
                <Toggle
                  checked={choices.includeDescription}
                  onChange={(value) => set("includeDescription", value)}
                  label="Description"
                  hint="You can edit it before sharing."
                >
                  <Textarea
                    aria-label="Public description"
                    aria-invalid={errors.description ? true : undefined}
                    rows={4}
                    maxLength={5000}
                    value={choices.description}
                    onChange={(event) => set("description", event.target.value)}
                  />
                  {errors.description ? (
                    <p className="mt-1 text-xs text-danger">{errors.description}</p>
                  ) : null}
                </Toggle>
              ) : null}

              {source.link ? (
                <Toggle
                  checked={choices.includeLink}
                  onChange={(value) => set("includeLink", value)}
                  label={
                    <span className="inline-flex items-center gap-1.5">
                      <Link2 className="size-3.5" aria-hidden />
                      Link to {source.link.host}
                    </span>
                  }
                  hint={<span className="break-all">{source.link.url}</span>}
                />
              ) : null}

              {source.details.map((option) => (
                <Toggle
                  key={option.key}
                  checked={choices.details.includes(option.key)}
                  onChange={(value) =>
                    set(
                      "details",
                      value
                        ? [...choices.details, option.key]
                        : choices.details.filter((key) => key !== option.key),
                    )
                  }
                  label={option.label}
                  hint={<span className="line-clamp-2">{detailText(option.value)}</span>}
                />
              ))}
            </div>
          </div>

          <div className="grid gap-2">
            <p className="text-sm font-medium text-ink">Picture</p>
            <div role="radiogroup" aria-label="Image" className="flex flex-wrap gap-1.5">
              {coverOptions.map((option) => (
                <Chip
                  key={option.value}
                  role="radio"
                  aria-pressed={undefined}
                  aria-checked={choices.cover === option.value}
                  active={choices.cover === option.value}
                  onClick={() => set("cover", option.value)}
                >
                  {option.label}
                </Chip>
              ))}
              {publication ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => fileInput.current?.click()}
                    disabled={uploading || pending}
                  >
                    <ImagePlus aria-hidden />
                    {uploading ? "Uploading…" : "Upload another"}
                  </Button>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadImage(file);
                    }}
                  />
                </>
              ) : null}
            </div>
            <p className="text-xs text-ink-muted">
              A public copy is made. Your own file is never shared.
            </p>
          </div>

          {onLocate ? <LocationRow onOpen={onLocate} /> : null}

          <p className="flex items-start gap-2 border-t border-line pt-4 text-[0.8125rem] leading-relaxed text-ink-muted">
            <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              {takenBack ? "It isn't shared right now. " : null}
              Never shared: your private notes, tags, private collections, progress and dates
              {source.type === "place" ? ", or the pin on your own map" : ""}. Public collections
              it&apos;s in show this post, too. You can change it or take it back at any time.
            </span>
          </p>
        </div>
      </div>
    </DialogPanel>
  );
}
