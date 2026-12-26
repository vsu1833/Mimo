"use client";

import {
  ArrowDown,
  ArrowUp,
  Ellipsis,
  EyeOff,
  Globe,
  ImageUp,
  Images,
  Plus,
  Replace,
  Rows3,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { EditorBar, SaveLabel } from "@/components/layout/editor-bar";
import { Button, IconButton, textLinkClasses } from "@/components/ui/button";
import { InlineField } from "@/components/ui/inline-field";
import { DropdownMenu, type MenuEntry } from "@/components/ui/menu";
import { Photo } from "@/components/ui/photo";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { itemTypeMeta } from "@/features/library/item-types";
import { COVER_MAX, readImage, uploadToPath } from "@/features/library/upload";
import { recommendationByline } from "@/features/publishing/public-details";
import type { PublicRecommendation } from "@/features/publishing/types";
import { refocus } from "@/lib/refocus";
import { cn } from "@/lib/utils";
import {
  addSection,
  groupEntries,
  moveEntry,
  moveEntryToSection,
  moveSection,
  removeEntry,
  removeSection,
  setEntryNote,
  updateSection,
  visibleEntries,
  type GuideDraft,
} from "../draft";
import { GUIDE_NOTE_MAX } from "../schema";
import { guideImage, type OwnGuide, type OwnGuideEntry } from "../types";
import { RecommendationThumb } from "./recommendation-thumb";

/**
 * What the editors of collections and of Community Maps have in common: saving,
 * looking at it the way others do, recommendations to arrange, and a cover.
 */

/** What things are called in each editor. */
export interface EditorWords {
  /** The whole thing: "collection", "map". */
  whole: string;
  /** What's in it: "pick", "place". */
  item: string;
  items: string;
  /** What it's divided into, capitalised: "Section", "Group". */
  group: string;
  /** What such a part might be called. */
  groupExample: string;
  /** Entries outside any of those. */
  ungrouped: string;
  /** Who sees it: "readers", "visitors". */
  readers: string;
  /** What taking out something of the owner's own is, where they keep it. */
  hideOwn?: string;
  /** Under the preview's title while nobody else can see it. */
  notYet?: string;
}

export type EditorMode = "edit" | "preview";

/** Saving, looking at it the way others will, and who can see it. */
export function StoryBar({
  back,
  live,
  dirty,
  busy,
  mode,
  onMode,
  audience,
  ready = false,
  menu,
  onSave,
  onPublish,
}: {
  back: ReactNode;
  live: boolean;
  dirty: boolean;
  busy: boolean;
  mode: EditorMode;
  onMode: (mode: EditorMode) => void;
  /** Says who can see it and changes that, for what isn't published but switched. */
  audience?: ReactNode;
  /** Whether there's anything in it to publish. */
  ready?: boolean;
  menu: MenuEntry[];
  onSave: () => void;
  onPublish?: () => void;
}) {
  const show = (next: EditorMode) => {
    onMode(next);
    window.scrollTo({ top: 0 });
  };
  const views = [
    { value: "edit" as const, label: "Edit" },
    { value: "preview" as const, label: "Preview" },
  ];
  const idle = busy || !dirty;
  return (
    <>
      <EditorBar
        back={back}
        status={
          dirty ? (
            "Unsaved changes"
          ) : audience ? null : live ? (
            <span className="inline-flex items-center gap-1.5">
              <Globe className="size-3.5 shrink-0 text-sage" aria-hidden />
              Public
            </span>
          ) : (
            <>
              Draft<span className="max-sm:sr-only">, only you can see it</span>
            </>
          )
        }
      >
        <SegmentedControl
          label="View"
          className="mr-1 max-sm:hidden"
          value={mode}
          onChange={show}
          options={views}
        />
        {audience}
        {/* Stays in place when there's nothing to save, so the focus does too. */}
        <Button
          variant={(live || audience) && dirty ? "primary" : "secondary"}
          size="sm"
          aria-disabled={idle}
          onClick={() => {
            if (!idle) onSave();
          }}
        >
          <SaveLabel busy={busy} dirty={dirty} />
        </Button>
        {live || !ready || !onPublish ? null : (
          <Button
            size="sm"
            disabled={busy}
            onClick={mode === "preview" ? onPublish : () => show("preview")}
          >
            {mode === "preview" ? "Publish now" : "Publish…"}
          </Button>
        )}
        {menu.length ? (
          <DropdownMenu
            label="More options"
            items={menu}
            renderTrigger={(props) => (
              <IconButton {...props} label="More options" size="sm" className="-mr-1.5">
                <Ellipsis aria-hidden />
              </IconButton>
            )}
          />
        ) : null}
      </EditorBar>
      <SegmentedControl
        fill
        label="View"
        className="mt-4 sm:hidden"
        value={mode}
        onChange={show}
        options={views}
      />
    </>
  );
}

/** What it's about, then what's in it, with the cover beside them where there's room. */
export const editorColumns =
  "mt-5 grid gap-8 sm:mt-8 lg:grid-cols-[minmax(0,1fr)_18rem] lg:grid-rows-[auto_1fr] lg:gap-x-12";

/** While an editor loads. */
export function StoryEditorSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label}>
      <EditorBar back={<Skeleton className="h-5 w-24" />} status={null}>
        <Skeleton className="h-8 w-40" />
      </EditorBar>
      <div className={editorColumns}>
        <div className="grid content-start gap-4">
          <Skeleton className="h-11 w-2/3" />
          <Skeleton className="h-16 w-full" />
        </div>
        <Skeleton className="aspect-[4/3] w-full rounded-card max-lg:hidden lg:col-start-2 lg:row-span-2 lg:row-start-1" />
        <div className="grid content-start gap-3 border-t border-line pt-6">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-16 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** The real page, fed with what hasn't been saved yet. */
export function PreviewFrame({
  words,
  live,
  dirty,
  children,
}: {
  words: EditorWords;
  live: boolean;
  dirty: boolean;
  children: ReactNode;
}) {
  return (
    <div className="mt-4 sm:mt-6">
      <p className="text-sm text-ink-muted">
        {live
          ? dirty
            ? `How it will look to ${words.readers} once you save.`
            : `This is what ${words.readers} see.`
          : (words.notYet ??
            `This is what ${words.readers} will see. Nothing is public until you publish.`)}
      </p>
      <div className="mt-3 rounded-panel border border-line px-4 py-6 [--bar:calc(var(--spacing-topbar)+3.5rem)] sm:p-8">
        {children}
      </div>
    </div>
  );
}

/** Its title and what it's about, looking the way they do on its page. */
export function StoryFields({
  words,
  draft,
  onChange,
  max,
  descriptionPlaceholder,
}: {
  words: EditorWords;
  draft: GuideDraft;
  onChange: (draft: GuideDraft) => void;
  max: { title: number; description: number };
  descriptionPlaceholder: string;
}) {
  return (
    <div className="grid gap-1.5">
      <InlineField
        label="Title"
        lines={false}
        className="font-serif text-[2rem] leading-[1.1] text-ink sm:text-[2.5rem]"
        value={draft.title}
        maxLength={max.title}
        placeholder={`Untitled ${words.whole}`}
        onText={(title) => onChange({ ...draft, title })}
      />
      <InlineField
        label="Description"
        className="text-base leading-relaxed text-ink"
        value={draft.description}
        maxLength={max.description}
        placeholder={descriptionPlaceholder}
        onText={(description) => onChange({ ...draft, description })}
      />
    </div>
  );
}

/** Everything in it, in order: what isn't in a part of its own first, then each part. */
export function StoryParts({
  words,
  draft,
  onChange,
  onPick,
  owner,
  extra,
  numbered = false,
  max,
}: {
  words: EditorWords;
  draft: GuideDraft;
  onChange: (draft: GuideDraft) => void;
  /** Choose something to add, or to put in the place of something. */
  onPick: (where: { sectionId: string | null; replaceId?: string }) => void;
  /** Whose it is. Others are named beside what they recommended. */
  owner: string;
  /** Anything more to say or do about an available entry. */
  extra?: (recommendation: PublicRecommendation) => ReactNode;
  /** Show the numbers their pins have. */
  numbered?: boolean;
  max: { parts: number; title: number; description: number };
}) {
  const part = words.group.toLowerCase();
  const divided = draft.sections.length > 0;
  const numbers = numbered
    ? groupEntries(draft.sections, visibleEntries(draft)).flatMap((group) =>
        group.entries.map((entry) => entry.id),
      )
    : [];
  const list = (sectionId: string | null, entries: OwnGuideEntry[]) => (
    <EntryList
      entries={entries}
      words={words}
      owner={owner}
      extra={extra}
      numbers={numbers}
      draft={draft}
      onChange={onChange}
      onReplace={(id) => onPick({ sectionId, replaceId: id })}
    />
  );
  const add = (sectionId: string | null) => (
    <Button
      variant="ghost"
      size="sm"
      className="-ml-3 justify-self-start"
      onClick={() => onPick({ sectionId })}
    >
      <Plus aria-hidden />
      Add {words.items}
    </Button>
  );

  return (
    <div className="grid gap-8">
      {groupEntries(draft.sections, draft.entries).map(({ section, entries }) => {
        if (!section) {
          const title = divided ? words.ungrouped : capitalized(words.items);
          return (
            <section key="lead" aria-label={title} className="border-t border-line pt-6">
              <h2 className="text-display-sm">{title}</h2>
              {divided ? (
                <p className="mt-0.5 text-sm text-ink-muted">Shown first, before any {part}.</p>
              ) : null}
              {entries.length ? (
                <div className="mt-2 grid gap-2">
                  {list(null, entries)}
                  {add(null)}
                </div>
              ) : divided ? (
                <div className="mt-2 grid">{add(null)}</div>
              ) : (
                <div className="mt-4 flex flex-col items-center rounded-card border border-dashed border-line-strong px-5 py-10 text-center">
                  <p className="text-sm text-ink-muted">
                    Nothing here yet. Choose from what you and others have shared.
                  </p>
                  <Button className="mt-4" onClick={() => onPick({ sectionId: null })}>
                    <Plus aria-hidden />
                    Add {words.items}
                  </Button>
                </div>
              )}
            </section>
          );
        }
        const index = draft.sections.indexOf(section);
        const number = index + 1;
        return (
          <section
            key={section.id}
            aria-label={section.title || `${words.group} ${number}`}
            className="border-t border-line pt-5"
          >
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <InlineField
                  label={`${words.group} ${number}: title`}
                  lines={false}
                  className="font-serif text-[1.625rem] leading-tight text-ink"
                  value={section.title}
                  maxLength={max.title}
                  placeholder={words.groupExample}
                  onText={(title) => onChange(updateSection(draft, section.id, { title }))}
                />
                <InlineField
                  label={`${words.group} ${number}: description`}
                  className="text-[0.9375rem] leading-relaxed text-ink-muted pointer-coarse:text-base"
                  value={section.description ?? ""}
                  maxLength={max.description}
                  placeholder={`Add a line about this ${part}`}
                  onText={(description) =>
                    onChange(updateSection(draft, section.id, { description }))
                  }
                />
              </div>
              <DropdownMenu
                label={`${words.group} ${number}`}
                items={[
                  {
                    label: `Move ${part} up`,
                    icon: ArrowUp,
                    disabled: index === 0,
                    onSelect: () => onChange(moveSection(draft, section.id, -1)),
                  },
                  {
                    label: `Move ${part} down`,
                    icon: ArrowDown,
                    disabled: number === draft.sections.length,
                    onSelect: () => onChange(moveSection(draft, section.id, 1)),
                  },
                  { type: "separator" },
                  {
                    label: `Delete ${part}`,
                    icon: Trash2,
                    hint: entries.length ? `Its ${words.items} are kept` : undefined,
                    onSelect: () => onChange(removeSection(draft, section.id)),
                  },
                ]}
                renderTrigger={(props) => (
                  <IconButton
                    {...props}
                    label={`Options for ${section.title || `${part} ${number}`}`}
                    size="sm"
                    className="mt-1"
                  >
                    <Ellipsis aria-hidden />
                  </IconButton>
                )}
              />
            </div>
            <div className="mt-1.5 grid gap-2">
              {list(section.id, entries)}
              {add(section.id)}
            </div>
          </section>
        );
      })}

      {draft.entries.length && draft.sections.length < max.parts ? (
        <div className="border-t border-line pt-5">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onChange(addSection(draft, crypto.randomUUID()))}
          >
            <Rows3 aria-hidden />
            Add a {part}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

const capitalized = (text: string) => text[0].toUpperCase() + text.slice(1);

function EntryList({
  entries,
  numbers,
  draft,
  onChange,
  onReplace,
  ...row
}: {
  entries: OwnGuideEntry[];
  /** Ids of everything available, in the order it's numbered. */
  numbers: string[];
  words: EditorWords;
  owner: string;
  extra?: (recommendation: PublicRecommendation) => ReactNode;
  draft: GuideDraft;
  onChange: (draft: GuideDraft) => void;
  onReplace: (id: string) => void;
}) {
  const [said, setSaid] = useState("");
  if (!entries.length) return null;
  return (
    <>
      <ol className="divide-y divide-line">
        {entries.map((entry, index) => (
          <EntryRow
            key={entry.id}
            entry={entry}
            number={numbers.indexOf(entry.id) + 1}
            {...row}
            first={index === 0}
            last={index === entries.length - 1}
            draft={draft}
            onChange={onChange}
            onMove={(title, delta) => {
              onChange(moveEntry(draft, entry.id, delta));
              setSaid(`${title} is now number ${index + 1 + delta} of ${entries.length}`);
            }}
            onReplace={() => onReplace(entry.id)}
          />
        ))}
      </ol>
      <p role="status" className="sr-only">
        {said}
      </p>
    </>
  );
}

/** "Bakery · Lisbon" or "Movie · 2023": what it is, in a few words. */
function about({ type, details }: PublicRecommendation) {
  const kind = type === "place" ? details.place_category : null;
  return [
    typeof kind === "string" ? kind : itemTypeMeta[type].label,
    recommendationByline(type, details),
  ]
    .filter(Boolean)
    .join(" · ");
}

function EntryRow({
  entry,
  number,
  words,
  owner,
  extra,
  first,
  last,
  draft,
  onChange,
  onMove,
  onReplace,
}: {
  entry: OwnGuideEntry;
  /** 0 when it has none. */
  number: number;
  words: EditorWords;
  owner: string;
  extra?: (recommendation: PublicRecommendation) => ReactNode;
  first: boolean;
  last: boolean;
  draft: GuideDraft;
  onChange: (draft: GuideDraft) => void;
  onMove: (title: string, delta: -1 | 1) => void;
  onReplace: () => void;
}) {
  const rec = entry.recommendation;
  const title = rec?.title ?? entry.ownTitle ?? `A ${words.item} that's gone`;
  // It stays where its owner keeps it.
  const hides =
    Boolean(words.hideOwn) && (entry.ownTitle !== null || rec?.author.username === owner);
  const menu: MenuEntry[] = [
    { label: "Move up", icon: ArrowUp, disabled: first, onSelect: () => onMove(title, -1) },
    { label: "Move down", icon: ArrowDown, disabled: last, onSelect: () => onMove(title, 1) },
    ...(draft.sections.length
      ? ([
          { type: "separator" },
          { type: "label", label: `${words.group}` },
          {
            label: words.ungrouped,
            checked: !entry.sectionId,
            onSelect: () => onChange(moveEntryToSection(draft, entry.id, null)),
          },
          ...draft.sections.map((section, index) => ({
            label: section.title.trim() || `${words.group} ${index + 1}`,
            checked: entry.sectionId === section.id,
            onSelect: () => onChange(moveEntryToSection(draft, entry.id, section.id)),
          })),
        ] satisfies MenuEntry[])
      : []),
    { type: "separator" },
    {
      label: hides ? words.hideOwn! : `Remove from ${words.whole}`,
      icon: hides ? EyeOff : X,
      onSelect: () => onChange(removeEntry(draft, entry.id)),
    },
  ];

  return (
    <li
      id={rec ? `entry-${rec.id}` : undefined}
      tabIndex={-1}
      className="flex scroll-mt-40 items-start gap-3 py-3 focus-visible:outline-none"
    >
      {rec ? (
        <RecommendationThumb type={rec.type} src={rec.cover?.src} className="size-14" />
      ) : (
        <span className="flex size-14 shrink-0 items-center justify-center rounded-control bg-surface-muted text-warning">
          <Unlink className="size-4" aria-hidden />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-[0.9375rem] leading-snug font-medium break-words",
            rec ? "text-ink" : "text-ink-muted",
          )}
        >
          {number ? <span className="text-ink-muted tabular-nums">{number}. </span> : null}
          {title}
        </p>
        <p className="mt-0.5 text-[0.8125rem] break-words text-ink-muted">
          {rec
            ? [
                about(rec),
                rec.author.username === owner ? null : `shared by ${rec.author.displayName}`,
              ]
                .filter(Boolean)
                .join(" · ")
            : entry.inTrash
              ? `It's in your Trash, so ${words.readers} don't see it.`
              : entry.publicationId
                ? `Not shared right now, so ${words.readers} don't see it.`
                : `Deleted by the person who shared it, so ${words.readers} don't see it.`}
        </p>
        {rec ? (
          extra?.(rec)
        ) : (
          <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem]">
            <button
              type="button"
              className={cn(textLinkClasses, "inline-flex items-center gap-1.5")}
              onClick={onReplace}
            >
              <Replace className="size-3.5" aria-hidden />
              Replace it
            </button>
            {entry.inTrash ? (
              <Link href="/library/trash" className={textLinkClasses}>
                Restore it
              </Link>
            ) : entry.ownTitle ? (
              <Link href="/community/yours" className={textLinkClasses}>
                Share it again
              </Link>
            ) : null}
          </p>
        )}
        <InlineField
          label={`Your note about ${title}`}
          className="mt-0.5 text-sm leading-relaxed text-ink pointer-coarse:text-base"
          value={entry.note ?? ""}
          maxLength={GUIDE_NOTE_MAX}
          placeholder="Add a note: why it belongs here"
          onText={(note) => onChange(setEntryNote(draft, entry.id, note))}
        />
      </div>
      <span className="-mr-1.5 flex shrink-0 items-center">
        <IconButton
          label={`Move ${title} up`}
          size="sm"
          className="max-sm:hidden"
          disabled={first}
          onClick={(event) => {
            onMove(title, -1);
            refocus(event);
          }}
        >
          <ArrowUp aria-hidden />
        </IconButton>
        <IconButton
          label={`Move ${title} down`}
          size="sm"
          className="max-sm:hidden"
          disabled={last}
          onClick={(event) => {
            onMove(title, 1);
            refocus(event);
          }}
        >
          <ArrowDown aria-hidden />
        </IconButton>
        <DropdownMenu
          label={title}
          items={menu}
          renderTrigger={(props) => (
            <IconButton {...props} label={`Options for ${title}`} size="sm">
              <Ellipsis aria-hidden />
            </IconButton>
          )}
        />
      </span>
    </li>
  );
}

export type CoverChoice =
  | { kind: "upload"; path: string }
  | { kind: "recommendation"; publicationId: string }
  | { kind: "auto" };

type CoverSubject = Pick<
  OwnGuide,
  "id" | "cover" | "previews" | "hasUploadedCover" | "coverPublicationId" | "entries"
>;

/** The cover is saved as soon as it's chosen, apart from the text. */
export function CoverPanel({
  guide,
  words,
  bucket,
  newPath,
  onApply,
  children,
}: {
  guide: CoverSubject;
  words: EditorWords;
  bucket: string;
  /** Asks the server where an upload should go. */
  newPath: (
    id: string,
    ext: "webp" | "jpg",
  ) => Promise<{ ok: true; path: string } | { ok: false; error: string }>;
  /** Saves the choice. Resolves to what went wrong, if anything. */
  onApply: (cover: CoverChoice) => Promise<string | null>;
  /** The cover as it looks now. */
  children: ReactNode;
}) {
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, startAction] = useTransition();
  // Saved entries only: a cover has to come from what's already in the guide.
  const candidates = guide.entries.flatMap(({ recommendation }) =>
    recommendation?.cover ? [{ ...recommendation, src: recommendation.cover.src }] : [],
  );
  const chosen = guide.hasUploadedCover || Boolean(guide.coverPublicationId);

  const apply = async (cover: CoverChoice) => {
    const problem = await onApply(cover);
    if (problem) throw new Error(problem);
    setChoosing(false);
    toast({ title: "Cover updated", tone: "success" });
  };
  const run = (action: () => Promise<void>) =>
    startAction(async () => {
      try {
        await action();
      } catch (error) {
        toast({
          title: "Couldn't change the cover",
          description: error instanceof Error ? error.message : undefined,
          tone: "error",
        });
      }
    });

  const upload = (file: File) =>
    run(async () => {
      if (
        !/^image\/(jpeg|png|webp|gif|heic|heif|avif)$/.test(file.type) ||
        file.size > 20 * 1024 * 1024
      ) {
        throw new Error("Choose a JPEG, PNG or WebP photo under 20 MB.");
      }
      // Re-encoded in the browser, which also drops camera data such as location.
      const image = await readImage(file, COVER_MAX);
      if (!image?.thumbnail) throw new Error("This image couldn't be read. Try a JPEG or PNG.");
      const ext = image.thumbnail.type === "image/webp" ? "webp" : "jpg";
      const target = await newPath(guide.id, ext);
      if (!target.ok) throw new Error(target.error);
      await uploadToPath(target.path, image.thumbnail, undefined, bucket);
      await apply({ kind: "upload", path: target.path });
    });

  return (
    <section
      aria-label="Cover"
      className="grid items-center gap-x-4 gap-y-3 max-lg:grid-cols-[7rem_minmax(0,1fr)]"
    >
      {children}
      <div className="grid gap-1.5">
        <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
          {chosen
            ? "Your cover. Changes are saved right away."
            : guideImage(guide)
              ? `Using the first picture in the ${words.whole}.`
              : `Without a cover, the first picture in the ${words.whole} is used.`}
        </p>
        <div className="-ml-3 flex flex-wrap lg:ml-0 lg:gap-2">
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="Upload a cover image"
            tabIndex={-1}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) upload(file);
            }}
          />
          <Button
            variant="ghost"
            size="sm"
            className="lg:border lg:border-line-strong lg:text-ink"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            <ImageUp aria-hidden />
            {busy ? "Updating…" : "Upload"}
          </Button>
          {candidates.length ? (
            <Button
              variant="ghost"
              size="sm"
              className="lg:border lg:border-line-strong lg:text-ink"
              disabled={busy}
              aria-expanded={choosing}
              onClick={() => setChoosing((value) => !value)}
            >
              <Images aria-hidden />
              Choose
            </Button>
          ) : null}
          {chosen ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => run(() => apply({ kind: "auto" }))}
            >
              Reset
            </Button>
          ) : null}
        </div>
      </div>
      {choosing ? (
        <ul
          className="col-span-full grid grid-cols-5 gap-2 lg:grid-cols-4"
          aria-label={`Pictures in this ${words.whole}`}
        >
          {candidates.map((candidate) => (
            <li key={candidate.id}>
              <button
                type="button"
                disabled={busy}
                aria-label={`Use the picture of ${candidate.title}`}
                aria-pressed={guide.coverPublicationId === candidate.id}
                onClick={() =>
                  run(() => apply({ kind: "recommendation", publicationId: candidate.id }))
                }
                className="relative block aspect-square w-full overflow-hidden rounded-control bg-surface-muted ring-ink ring-offset-2 ring-offset-canvas transition-opacity hover:opacity-85 aria-pressed:ring-2"
              >
                <Photo src={candidate.src} fill sizes="80px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
