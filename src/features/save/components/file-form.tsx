"use client";

import { FileText, Image as ImageIcon, UploadCloud, X } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { DialogPanel } from "@/components/ui/dialog";
import { controlClasses, Field, Input } from "@/components/ui/input";
import {
  ACCEPT,
  fileProblem,
  formatBytes,
  looksLikeScreenshot,
  sniffMime,
  titleFromFileName,
  type AllowedMime,
  type UploadKind,
} from "@/features/library/files";
import { ITEM_TYPES, itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { discardUpload, saveUpload } from "@/features/library/save-actions";
import { TITLE_MAX } from "@/features/library/schema";
import { readImage, uploadFile, UploadError, type ImageInfo } from "@/features/library/upload";
import { callSave, whyUnanswered } from "@/lib/call-action";
import { localDay } from "@/lib/local-day";
import { cn } from "@/lib/utils";
import { ADD_KINDS } from "../kinds";
import { createDiscarder } from "../unused-uploads";
import { NoteField, SaveFooter } from "./form-parts";

interface Picked {
  file: File;
  mime: AllowedMime;
  image: ImageInfo | null;
  /** Local address of the picture, released when it's replaced or closed. */
  previewUrl: string | null;
}

type Phase =
  { at: "idle" } | { at: "reading" } | { at: "uploading"; done: number } | { at: "saving" };

const TYPES = ITEM_TYPES.filter((type) => type !== "note" && type !== "quote");

const unused = createDiscarder(discardUpload);

/** A photo, a screenshot or a PDF, uploaded privately. */
export function FileForm({
  kind,
  start,
  onBack,
  onClose,
  onSaved,
}: {
  kind: UploadKind;
  /** A file already dropped or pasted. */
  start?: File;
  onBack: () => void;
  onClose: () => void;
  onSaved: (saved: { id: string; title: string; type: ItemType }) => void;
}) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const [type, setType] = useState<ItemType>(kind);
  const [note, setNote] = useState("");
  const [phase, setPhase] = useState<Phase>({ at: start ? "reading" : "idle" });
  const [problem, setProblem] = useState<string>();
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const uploading = useRef<AbortController | null>(null);
  const preview = useRef<string | null>(null);

  const busy = phase.at !== "idle";
  const suggested = !picked
    ? ""
    : picked.image && looksLikeScreenshot(picked.file.name)
      ? `Screenshot ${localDay(new Date().toISOString())}`
      : titleFromFileName(picked.file.name);
  const titleValue = title ?? suggested;

  function replace(next: Picked | null) {
    if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = next?.previewUrl ?? null;
    setPicked(next);
    setTitle(null);
  }

  async function pick(file: File) {
    setError(undefined);
    const wrong = fileProblem(kind, file);
    setProblem(wrong ?? undefined);
    if (wrong) return setPhase({ at: "idle" });
    setPhase({ at: "reading" });
    try {
      // Trust the file's contents, not its name or reported type.
      const mime = sniffMime(new Uint8Array(await file.slice(0, 32).arrayBuffer()));
      if (!mime || (kind === "pdf") !== (mime === "application/pdf")) {
        setProblem(
          kind === "pdf"
            ? "That file isn't a valid PDF."
            : "That isn't a picture we can keep. Choose a JPEG, PNG, WebP, GIF or AVIF.",
        );
        return;
      }
      const image = kind === "image" ? await readImage(file) : null;
      replace({ file, mime, image, previewUrl: image ? URL.createObjectURL(file) : null });
    } catch {
      setProblem("We couldn't read that file. Try another one.");
    } finally {
      setPhase({ at: "idle" });
    }
  }

  const pickRef = useRef(pick);
  useEffect(() => {
    pickRef.current = pick;
  });
  useEffect(() => {
    if (start) void pickRef.current(start);
  }, [start]);
  useEffect(
    () => () => {
      uploading.current?.abort();
      if (preview.current) URL.revokeObjectURL(preview.current);
    },
    [],
  );

  async function save() {
    if (busy) return;
    if (!picked) {
      setProblem(kind === "pdf" ? "Choose a PDF first." : "Choose a picture first.");
      return;
    }
    setError(undefined);
    const controller = new AbortController();
    uploading.current = controller;
    setPhase({ at: "uploading", done: 0 });
    const uploadId = crypto.randomUUID();
    try {
      const uploaded = await uploadFile(
        uploadId,
        picked.file,
        picked.mime,
        picked.image,
        (done) => setPhase({ at: "uploading", done }),
        controller.signal,
      );
      setPhase({ at: "saving" });
      const result = await callSave(() =>
        saveUpload({
          kind,
          uploadId,
          type,
          title: titleValue.trim() || suggested || ADD_KINDS[kind].label,
          description: "",
          notes: note,
          fileName: picked.file.name,
          width: uploaded.width,
          height: uploaded.height,
          titleEdited: title !== null,
          typeEdited: type !== kind,
        }),
      );
      if (result.ok) {
        void unused.retry();
        onSaved({ id: result.id, title: titleValue.trim() || suggested, type });
        return;
      }
      setError(`${result.error} Nothing you filled in is lost.`);
      void unused.discard(uploadId);
    } catch (caught) {
      if (caught && typeof caught === "object" && "digest" in caught) throw caught;
      // Whatever part of it already arrived is removed.
      void unused.discard(uploadId);
      if (caught instanceof DOMException && caught.name === "AbortError") return;
      setError(caught instanceof UploadError ? caught.message : whyUnanswered(caught));
    } finally {
      uploading.current = null;
      setPhase({ at: "idle" });
    }
  }

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && !busy) void pick(file);
  };

  return (
    <DialogPanel
      title={ADD_KINDS[kind].title}
      onBack={onBack}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      footer={
        <SaveFooter
          label={kind === "pdf" ? "Save PDF" : "Save image"}
          pending={busy}
          pendingLabel={
            phase.at === "uploading"
              ? `Uploading ${Math.round(phase.done * 100)}%`
              : phase.at === "reading"
                ? "Reading…"
                : "Saving…"
          }
          error={error}
          onCancel={onClose}
        >
          {phase.at === "uploading" || phase.at === "saving" ? (
            <div
              role="progressbar"
              aria-label="Upload"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={phase.at === "uploading" ? Math.round(phase.done * 100) : 100}
              className="h-1.5 max-w-56 overflow-hidden rounded-full bg-surface-muted"
            >
              <div
                className="h-full rounded-full bg-ink transition-[width] duration-200"
                style={{
                  width: `${phase.at === "uploading" ? Math.max(3, phase.done * 100) : 100}%`,
                }}
              />
            </div>
          ) : undefined}
        </SaveFooter>
      }
    >
      <input
        ref={input}
        type="file"
        accept={ACCEPT[kind]}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void pick(file);
        }}
      />
      {picked ? (
        <div className="grid gap-4">
          <div className="overflow-hidden rounded-card border border-line">
            {picked.previewUrl ? (
              <div className="flex max-h-72 justify-center bg-surface-muted">
                {/* A local preview of the chosen file; it hasn't left the browser yet. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={picked.previewUrl}
                  alt="The chosen picture"
                  className="max-h-72 w-auto object-contain"
                />
              </div>
            ) : null}
            <div className="flex items-center gap-3 p-2.5 pl-3.5">
              {kind === "pdf" ? (
                <FileText className="size-5 shrink-0 text-ink-muted" aria-hidden />
              ) : (
                <ImageIcon className="size-5 shrink-0 text-ink-muted" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">
                  {picked.file.name || "Pasted picture"}
                </p>
                <p className="text-[0.8125rem] text-ink-muted">
                  {[
                    formatBytes(picked.file.size),
                    picked.image && `${picked.image.width} × ${picked.image.height}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                Replace
              </Button>
              <IconButton
                label="Remove"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setProblem(undefined);
                  replace(null);
                }}
              >
                <X aria-hidden />
              </IconButton>
            </div>
          </div>
          <FileProblem>{problem && `${problem} The one above is kept.`}</FileProblem>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <Field label="Title">
              {(field) => (
                <Input
                  {...field}
                  maxLength={TITLE_MAX}
                  value={titleValue}
                  disabled={busy}
                  onChange={(event) => setTitle(event.target.value)}
                />
              )}
            </Field>
            <Field label="Type">
              {(field) => (
                <select
                  {...field}
                  value={type}
                  disabled={busy}
                  onChange={(event) => setType(event.target.value as ItemType)}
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
          <NoteField value={note} onChange={setNote} disabled={busy} />
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            disabled={busy}
            autoFocus
            aria-describedby="save-file-hint"
            className={cn(
              "flex w-full flex-col items-center justify-center gap-1.5 rounded-card border border-dashed px-4 py-14 text-center transition-colors",
              dragging
                ? "border-ink bg-surface-muted"
                : problem
                  ? "border-danger"
                  : "border-line-strong hover:border-ink-subtle hover:bg-surface-muted/50",
            )}
          >
            <UploadCloud className="mb-1 size-6 text-ink-subtle" strokeWidth={1.75} aria-hidden />
            <span className="text-sm font-medium text-ink">
              {phase.at === "reading"
                ? "Reading the file…"
                : kind === "pdf"
                  ? "Choose a PDF"
                  : "Choose a picture"}
            </span>
            <span id="save-file-hint" className="text-[0.8125rem] text-ink-muted">
              {kind === "pdf"
                ? "or drop it here. Up to 25 MB."
                : "or drop it here, or paste it. JPEG, PNG, WebP, GIF or AVIF, up to 20 MB."}
            </span>
          </button>
          <FileProblem className="mt-2">{problem}</FileProblem>
        </>
      )}
    </DialogPanel>
  );
}

/** Why the file just chosen can't be used. */
function FileProblem({ children, className }: { children?: string; className?: string }) {
  return children ? (
    <p role="alert" className={cn("text-sm text-danger", className)}>
      {children}
    </p>
  ) : null;
}
