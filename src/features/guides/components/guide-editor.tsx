"use client";

import { Copy, ExternalLink, Undo2, Unlink } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { underEditorBar } from "@/components/layout/editor-bar";
import { BackLink } from "@/components/layout/page-header";
import type { MenuEntry } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { VisibilityControl } from "@/features/library/components/visibility-control";
import { newCoverPath } from "@/features/library/organize-actions";
import { ITEM_ASSETS_BUCKET } from "@/features/library/storage";
import type { PublicRecommendation } from "@/features/publishing/types";
import { callAction, unreachable } from "@/lib/call-action";
import { LEAVE, useUnsavedWarning } from "@/lib/use-unsaved-warning";
import { cn } from "@/lib/utils";
import { saveGuide, setGuideCover } from "../actions";
import {
  addEntry,
  draftFrom,
  groupEntries,
  replaceEntry,
  sameDraft,
  toSaveInput,
  visibleEntries,
  type GuideDraft,
} from "../draft";
import {
  GUIDE_DESCRIPTION_MAX,
  GUIDE_ENTRIES_MAX,
  GUIDE_SECTION_DESCRIPTION_MAX,
  GUIDE_SECTIONS_MAX,
  GUIDE_TITLE_MAX,
} from "../schema";
import {
  collectionPath,
  guidePath,
  type GuideAuthor,
  type GuideSource,
  type OwnGuide,
} from "../types";
import { useShareGuide } from "../use-share-guide";
import { EntryPicker } from "./entry-picker";
import { GuideCover } from "./guide-card";
import {
  CoverPanel,
  editorColumns,
  PreviewFrame,
  StoryBar,
  StoryFields,
  StoryParts,
  type EditorMode,
  type EditorWords,
} from "./guide-editor-parts";
import { GuideView } from "./guide-view";

const WORDS: EditorWords = {
  whole: "collection",
  item: "pick",
  items: "picks",
  group: "Section",
  groupExample: "Section title, such as Breakfast",
  ungrouped: "Opening picks",
  readers: "others",
  hideOwn: "Hide from others",
  notYet: "This is what others see once it's public. Now it's private, so only you do.",
};

type Picking = { sectionId: string | null; replaceId?: string };

/**
 * Arranges what others see in a collection: its name and description, cover,
 * sections, what's in them, notes and order. Changes are kept here until Save,
 * which sends them together, so nobody ever sees a half-edited collection. The
 * preview is the real page component, fed with the unsaved draft.
 */
export function GuideEditor({
  guide,
  source,
  author,
  initialMode = "edit",
}: {
  guide: OwnGuide;
  /** Everything in the collection, whether others see it or not. */
  source: { name: string; saves: GuideSource[]; hasMore: boolean };
  author: GuideAuthor;
  initialMode?: EditorMode;
}) {
  const toast = useToast();
  const router = useRouter();
  const { copy } = useShareGuide();
  const [server, setServer] = useState(guide);
  const [draft, setDraft] = useState<GuideDraft>(() => draftFrom(guide));
  const [mode, setMode] = useState<EditorMode>(initialMode);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startAction] = useTransition();

  const dirty = !sameDraft(draft, draftFrom(server));
  const live = server.visibility === "public";
  const added = new Set(draft.entries.flatMap((entry) => entry.publicationId ?? []));
  const visible = visibleEntries(draft);
  const missing = draft.entries.length - visible.length;

  // Newer server data (after a refresh). Unsaved edits win, and keep the
  // revision they started from so a clash is noticed when saving.
  const [previous, setPrevious] = useState(guide);
  if (previous !== guide) {
    setPrevious(guide);
    setServer(dirty ? { ...guide, revision: server.revision } : guide);
    if (!dirty) setDraft(draftFrom(guide));
  }

  useUnsavedWarning(dirty);

  /** Saves the draft. Resolves to the saved guide, or null if it wasn't saved. */
  async function save(): Promise<OwnGuide | null> {
    if (!dirty) return server;
    setError(null);
    const submitted = draft;
    const result = await saveGuide(server.id, toSaveInput(submitted, server.revision)).catch(
      unreachable,
    );
    if (!result.ok) {
      setError(result.error);
      setMode("edit");
      toast({
        title: "Couldn't save",
        description: result.error,
        tone: "error",
        action: result.conflict
          ? { label: "Reload", onClick: () => window.location.reload() }
          : undefined,
      });
      return null;
    }
    setServer(result.guide);
    // Anything typed while saving stays, as unsaved changes.
    setDraft((current) => (current === submitted ? draftFrom(result.guide) : current));
    return result.guide;
  }

  const onSave = () =>
    startAction(async () => {
      if (await save()) {
        toast({
          title: "Saved",
          description: live ? "Others see it like this now." : "Only you can see it.",
          tone: "success",
        });
      }
    });

  const add = (recommendations: PublicRecommendation[]) => {
    if (!picking) return;
    if (picking.replaceId) {
      const [replacement] = recommendations;
      setDraft(replaceEntry(draft, picking.replaceId, replacement, crypto.randomUUID()));
      setPicking(null);
      return;
    }
    setDraft((current) =>
      recommendations
        .slice(0, GUIDE_ENTRIES_MAX - current.entries.length)
        .reduce(
          (next, recommendation) =>
            addEntry(next, recommendation, crypto.randomUUID(), picking.sectionId),
          current,
        ),
    );
  };

  const menu: MenuEntry[] = [
    ...(dirty
      ? ([
          {
            label: "Discard changes",
            icon: Undo2,
            onSelect: () => {
              setDraft(draftFrom(server));
              setError(null);
            },
          },
        ] satisfies MenuEntry[])
      : []),
    ...(live
      ? ([
          {
            label: "View as others see it",
            icon: ExternalLink,
            onSelect: () => {
              if (!dirty || window.confirm(LEAVE)) router.push(guidePath(server.slug) as Route);
            },
          },
          { label: "Copy link", icon: Copy, onSelect: () => void copy(server.slug) },
        ] satisfies MenuEntry[])
      : []),
  ];

  return (
    <>
      <h1 className="sr-only">Arrange {draft.title.trim() || "your collection"}</h1>
      <StoryBar
        back={
          <BackLink href={collectionPath(server.id) as Route}>
            <span className="max-sm:sr-only">Collection</span>
          </BackLink>
        }
        live={live}
        dirty={dirty}
        busy={busy}
        mode={mode}
        onMode={setMode}
        audience={
          <VisibilityControl
            // What isn't on this page is offered here, under Add.
            asks={false}
            collection={{
              id: server.id,
              name: server.title,
              slug: server.slug,
              visibility: server.visibility,
            }}
          />
        }
        menu={menu}
        onSave={onSave}
      />

      {mode === "preview" ? (
        <PreviewFrame words={WORDS} live={live} dirty={dirty}>
          <GuideView
            linked={false}
            guide={{
              title: draft.title.trim() || "Untitled collection",
              description: draft.description.trim() || null,
              author,
              publishedAt: server.publishedAt,
              updatedAt: server.updatedAt,
              cover: server.cover,
              previews: groupEntries(draft.sections, visible).flatMap((group) =>
                group.entries.flatMap((entry) => entry.recommendation.cover?.src ?? []),
              ),
              sections: draft.sections.map((section) => ({
                ...section,
                title: section.title.trim() || "Untitled section",
                description: section.description?.trim() || null,
              })),
              entries: visible,
            }}
          />
        </PreviewFrame>
      ) : (
        <div className={editorColumns}>
          <div className="grid min-w-0 gap-4">
            {error ? <Notice tone="error">{error}</Notice> : null}
            <StoryFields
              words={WORDS}
              draft={draft}
              onChange={setDraft}
              max={{ title: GUIDE_TITLE_MAX, description: GUIDE_DESCRIPTION_MAX }}
              descriptionPlaceholder="Set the scene: what this is, and who it's for"
            />
            <p className="text-[0.8125rem] text-ink-muted">
              {live
                ? "Others see what's on this page, in this order, and nothing else of the collection."
                : "The collection is private, so only you see this. Once it's public, others see what's on this page and nothing else of the collection."}{" "}
              Your ratings, reviews and notes stay private, except in what you&apos;ve posted in
              Community.
            </p>
            {missing ? (
              <Notice tone="warning" icon={Unlink}>
                {missing === 1
                  ? "1 pick can't be shown right now, so others don't see it."
                  : `${missing} picks can't be shown right now, so others don't see them.`}{" "}
                Remove or replace {missing === 1 ? "it" : "them"} below. Anything you leave comes
                back once it&apos;s shared or restored again.
              </Notice>
            ) : null}
          </div>

          <aside
            className={cn("min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1", underEditorBar)}
          >
            <CoverPanel
              guide={server}
              words={WORDS}
              bucket={ITEM_ASSETS_BUCKET}
              newPath={(id, ext) => newCoverPath(id, ext)}
              onApply={async (cover) => {
                const result = await callAction(() => setGuideCover(server.id, cover));
                if (!result.ok) return result.error;
                // Only the cover changed; keep the revision this draft is based on.
                setServer((current) => ({ ...result.guide, revision: current.revision }));
                return null;
              }}
            >
              <GuideCover guide={{ cover: server.cover, previews: server.previews }} />
            </CoverPanel>
          </aside>

          <StoryParts
            words={WORDS}
            draft={draft}
            onChange={setDraft}
            onPick={setPicking}
            owner={author.username}
            max={{
              parts: GUIDE_SECTIONS_MAX,
              title: GUIDE_TITLE_MAX,
              description: GUIDE_SECTION_DESCRIPTION_MAX,
            }}
          />
        </div>
      )}

      <EntryPicker
        open={Boolean(picking)}
        onClose={() => setPicking(null)}
        source={source}
        added={added}
        full={!picking?.replaceId && draft.entries.length >= GUIDE_ENTRIES_MAX}
        replacing={Boolean(picking?.replaceId)}
        onAdd={add}
      />
    </>
  );
}
