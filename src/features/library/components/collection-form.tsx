"use client";

import { Folder, Wand2 } from "lucide-react";
import type { Route } from "next";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { CoverArt } from "@/components/ui/cover-art";
import { DialogPanel, DialogSurface } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { Photo } from "@/components/ui/photo";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useAudience } from "@/features/guides/components/audience";
import type { CollectionSummary } from "@/features/library/data";
import { IMAGE_MIME_TYPES } from "@/features/library/files";
import {
  COLLECTION_DESCRIPTION_MAX,
  COLLECTION_NAME_MAX,
  finalRules,
  type CollectionKind,
  type SmartRules,
} from "@/features/library/organize";
import {
  createCollection,
  getCoverCandidates,
  newCoverPath,
  setCollectionCover,
  updateCollection,
  type CoverCandidate,
} from "@/features/library/organize-actions";
import { COVER_MAX, readImage, uploadToPath } from "@/features/library/upload";
import { VISIBILITIES, type Visibility } from "@/features/library/visibility";
import { callAction } from "@/lib/call-action";
import { cn } from "@/lib/utils";
import { visibilityWords } from "./visibility-mark";

const SmartRulesEditor = dynamic(() =>
  import("./smart-rules-editor").then((m) => m.SmartRulesEditor),
);

const MAX_COVER_INPUT = 20 * 1024 * 1024;

type CoverDraft =
  | { kind: "keep" }
  | { kind: "auto" }
  | { kind: "item"; itemId: string; image: string }
  | { kind: "file"; blob: Blob; preview: string };

/**
 * Create or edit a collection: name, description, who can see it, cover and,
 * for smart collections, the rules.
 */
export function CollectionForm({
  collection,
  onClose,
}: {
  collection?: CollectionSummary;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const { choose } = useAudience();
  const fileRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState(collection?.name ?? "");
  const [description, setDescription] = useState(collection?.description ?? "");
  const [kind, setKind] = useState<CollectionKind>(collection?.kind ?? "manual");
  const [visibility, setVisibility] = useState<Visibility>(collection?.visibility ?? "public");
  const [rules, setRules] = useState<SmartRules>(collection?.rules ?? {});
  const [cover, setCover] = useState<CoverDraft>({ kind: "keep" });
  const [candidates, setCandidates] = useState<CoverCandidate[] | null>(null);
  const [showCandidates, setShowCandidates] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Free the preview's object URL when it's replaced or the dialog closes.
  const preview = cover.kind === "file" ? cover.preview : null;
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const editing = Boolean(collection);
  const shownCover =
    cover.kind === "file"
      ? cover.preview
      : cover.kind === "item"
        ? cover.image
        : cover.kind === "auto"
          ? null
          : (collection?.cover ?? null);

  async function pickFile(file: File | undefined) {
    if (!file) return;
    if (
      !(IMAGE_MIME_TYPES as readonly string[]).includes(file.type) ||
      file.size > MAX_COVER_INPUT
    ) {
      toast({
        title: "That image can't be used",
        description: "Choose a JPEG, PNG, WebP or HEIC image under 20 MB.",
        tone: "error",
      });
      return;
    }
    const image = await readImage(file, COVER_MAX);
    if (!image?.thumbnail) {
      toast({
        title: "That image couldn't be read",
        description: "Try a JPEG or PNG instead.",
        tone: "error",
      });
      return;
    }
    setCover({
      kind: "file",
      blob: image.thumbnail,
      preview: URL.createObjectURL(image.thumbnail),
    });
    setShowCandidates(false);
  }

  function openCandidates() {
    setShowCandidates((shown) => !shown);
    if (candidates || !collection) return;
    void callAction(() => getCoverCandidates(collection.id)).then((result) =>
      setCandidates(result.ok ? result.items : []),
    );
  }

  async function applyCover(id: string) {
    if (cover.kind === "keep") return true;
    if (cover.kind === "auto")
      return (await callAction(() => setCollectionCover(id, { kind: "auto" }))).ok;
    if (cover.kind === "item") {
      return (
        await callAction(() => setCollectionCover(id, { kind: "item", itemId: cover.itemId }))
      ).ok;
    }
    const ext = cover.blob.type === "image/webp" ? "webp" : "jpg";
    const target = await callAction(() => newCoverPath(id, ext));
    if (!target.ok) return false;
    try {
      await uploadToPath(target.path, cover.blob);
    } catch {
      return false;
    }
    return (await callAction(() => setCollectionCover(id, { kind: "upload", path: target.path })))
      .ok;
  }

  function submit() {
    setError(null);
    let smart: SmartRules | undefined;
    if (kind === "smart") {
      const checked = finalRules(rules);
      if (!checked.ok) {
        setError(checked.error);
        return;
      }
      smart = checked.rules;
    }
    startTransition(async () => {
      let id = collection?.id ?? "";
      /** Made public, with something in it that others don't see yet. */
      let decide = false;
      if (collection) {
        const result = await callAction(() =>
          updateCollection(collection.id, { name, description, visibility, rules: smart }),
        );
        if (!result.ok) return setError(result.error);
        decide = Boolean(result.decide);
      } else {
        const result = await callAction(() =>
          createCollection({ name, description, visibility, kind, rules: smart }),
        );
        if (!result.ok) return setError(result.error);
        id = result.id;
        decide = Boolean(result.decide);
      }
      const coverOk = await applyCover(id);
      if (!coverOk) {
        toast({
          title: "The cover couldn't be saved",
          description: "Everything else was saved. Try the cover again from Edit.",
          tone: "error",
        });
      } else {
        toast({
          title: editing ? "Collection updated" : `Created ${name.trim()}`,
          description:
            collection?.visibility === visibility
              ? undefined
              : visibility === "public"
                ? "It's on your profile, and anyone can open it."
                : "Only you can see it.",
          tone: "success",
        });
      }
      onClose();
      if (decide) choose({ id, name: name.trim() }, true);
      if (!editing) router.push(`/library/collections/${id}` as Route);
    });
  }

  const smart = kind === "smart";

  return (
    <DialogSurface open onClose={onClose} size="lg">
      <DialogPanel
        title={editing ? "Edit collection" : "New collection"}
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() && !isPending) submit();
        }}
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || !name.trim()}>
              {isPending ? "Saving…" : editing ? "Save changes" : "Create collection"}
            </Button>
          </>
        }
      >
        <div className="grid gap-x-8 gap-y-6 sm:grid-cols-[minmax(0,1fr)_12rem] sm:items-start">
          <div className="grid min-w-0 gap-5">
            {error ? <Notice tone="error">{error}</Notice> : null}
            {editing ? null : (
              <div>
                <SegmentedControl
                  label="Kind of collection"
                  value={kind}
                  onChange={setKind}
                  options={[
                    { value: "manual", label: "Hand-picked", icon: Folder },
                    { value: "smart", label: "Smart", icon: Wand2 },
                  ]}
                />
                <p className="mt-2 text-[0.8125rem] text-ink-muted">
                  {smart
                    ? "Gathers everything that matches its conditions, also what comes later."
                    : "You choose what goes in it."}
                </p>
              </div>
            )}
            <Field label="Name">
              {(props) => (
                <Input
                  {...props}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={COLLECTION_NAME_MAX}
                  placeholder={smart ? "Vegetarian recipes" : "Lisbon trip"}
                  autoComplete="off"
                  data-autofocus
                  required
                />
              )}
            </Field>
            <Field label="Description (optional)">
              {(props) => (
                <Textarea
                  {...props}
                  rows={2}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={COLLECTION_DESCRIPTION_MAX}
                />
              )}
            </Field>

            <div>
              <p className="mb-2 text-sm font-medium text-ink">Who can see it</p>
              <SegmentedControl<Visibility>
                label="Who can see it"
                value={visibility}
                onChange={setVisibility}
                options={VISIBILITIES.map((value) => ({
                  value,
                  label: visibilityWords[value].label,
                  icon: visibilityWords[value].icon,
                }))}
              />
              <p aria-live="polite" className="mt-2 text-[0.8125rem] text-ink-muted">
                {visibilityWords[visibility].says}
              </p>
            </div>

            {smart ? (
              <div className="grid gap-2">
                <p className="text-sm font-medium text-ink">Conditions</p>
                <SmartRulesEditor rules={rules} onChange={setRules} />
              </div>
            ) : null}
          </div>

          <div className="grid min-w-0 gap-2">
            <p className="text-sm font-medium text-ink">Cover</p>
            <CoverArt
              cover={shownCover}
              images={
                cover.kind === "keep" || cover.kind === "auto" ? (collection?.images ?? []) : []
              }
              icon={smart ? Wand2 : Folder}
              className="max-sm:max-w-48"
            />
            <div className="-ml-3 flex flex-wrap sm:flex-col sm:items-start">
              <input
                ref={fileRef}
                type="file"
                accept={IMAGE_MIME_TYPES.join(",")}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(event) => {
                  void pickFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>
                Upload a picture
              </Button>
              {editing ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={openCandidates}
                  aria-expanded={showCandidates}
                >
                  Choose from what&apos;s in it
                </Button>
              ) : null}
              {shownCover ? (
                <Button size="sm" variant="ghost" onClick={() => setCover({ kind: "auto" })}>
                  Remove
                </Button>
              ) : null}
            </div>
            {showCandidates ? (
              candidates === null ? (
                <div
                  role="status"
                  aria-label="Loading pictures"
                  className="grid grid-cols-3 gap-1.5"
                >
                  {[0, 1, 2].map((key) => (
                    <Skeleton key={key} className="aspect-square w-full" />
                  ))}
                </div>
              ) : candidates.length ? (
                <ul
                  className="grid max-h-48 grid-cols-3 gap-1.5 overflow-y-auto p-0.5"
                  aria-label="Cover pictures"
                >
                  {candidates.map((candidate) => {
                    const chosen = cover.kind === "item" && cover.itemId === candidate.id;
                    return (
                      <li key={candidate.id}>
                        <button
                          type="button"
                          aria-pressed={chosen}
                          onClick={() =>
                            setCover({ kind: "item", itemId: candidate.id, image: candidate.image })
                          }
                          aria-label={`Use the picture from ${candidate.title}`}
                          className={cn(
                            "relative block aspect-square w-full overflow-hidden rounded-control bg-surface-muted ring-2 ring-transparent",
                            chosen && "ring-ink",
                          )}
                        >
                          <Photo
                            src={candidate.image}
                            fill
                            sizes="10rem"
                            className="object-cover"
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-[0.8125rem] text-ink-muted">Nothing in it has a picture yet.</p>
              )
            ) : null}
          </div>
        </div>
      </DialogPanel>
    </DialogSurface>
  );
}
