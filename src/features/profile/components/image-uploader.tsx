"use client";

import { Camera, ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import Image from "next/image";
import { useId, useRef, useState, useTransition } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { removeProfileImage, setProfileImage } from "../actions";
import type { ProfileImageKind } from "../schema";
import { ACCEPTED_IMAGE_TYPES, ImageUploadError, uploadProfileImage } from "../upload";

const copy = {
  avatar: { label: "Profile picture", add: "Upload photo", change: "Change photo" },
  cover: { label: "Cover image", add: "Upload cover", change: "Change cover" },
} as const;

/**
 * Upload, replace or remove a profile picture or cover image. The file is
 * resized in the browser, uploaded to the user's own storage folder, and then
 * linked to the profile by a Server Action that verifies the path.
 */
export function ImageUploader({
  kind,
  userId,
  name,
  initialUrl,
  onChange,
  className,
}: {
  kind: ProfileImageKind;
  userId: string;
  /** Display name, for the initials fallback and alt text. */
  name: string;
  initialUrl: string | null;
  /** Called with the new public URL (or null) after a successful change. */
  onChange?: (url: string | null) => void;
  className?: string;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [url, setUrl] = useState(initialUrl);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  const onFile = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    startTransition(async () => {
      try {
        const path = await uploadProfileImage(userId, kind, file);
        const result = await setProfileImage(kind, path);
        if (!result.ok) throw new ImageUploadError(result.error);
        setUrl(result.data?.url ?? null);
        onChange?.(result.data?.url ?? null);
        toast({ title: `${copy[kind].label} updated`, tone: "success" });
      } catch (caught) {
        const message =
          caught instanceof ImageUploadError ? caught.message : "Something went wrong. Try again.";
        setError(message);
      } finally {
        if (inputRef.current) inputRef.current.value = "";
      }
    });
  };

  const onRemove = () => {
    setError(null);
    startTransition(async () => {
      const result = await removeProfileImage(kind);
      if (result.ok) {
        setUrl(null);
        onChange?.(null);
        toast({ title: `${copy[kind].label} removed` });
      } else {
        setError(result.error);
      }
    });
  };

  const preview =
    kind === "avatar" ? (
      <div className="relative">
        <Avatar name={name} src={url} size="xl" className="ring-4 ring-canvas" />
        <label
          htmlFor={inputId}
          className="absolute right-0 bottom-0 flex size-9 cursor-pointer items-center justify-center rounded-full border border-line bg-surface-raised text-ink shadow-2 transition-colors hover:bg-surface-muted"
        >
          <Camera className="size-4" aria-hidden />
          <span className="sr-only">{url ? copy.avatar.change : copy.avatar.add}</span>
        </label>
      </div>
    ) : (
      <label
        htmlFor={inputId}
        className="group relative block aspect-[3/1] w-full cursor-pointer overflow-hidden rounded-card border border-dashed border-line-strong bg-surface-muted"
      >
        {url ? (
          <Image src={url} alt="" fill unoptimized className="object-cover" />
        ) : (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-sm text-ink-muted">
            <ImagePlus className="size-5" aria-hidden />
            Add a cover image
          </span>
        )}
        <span className="sr-only">{url ? copy.cover.change : copy.cover.add}</span>
      </label>
    );

  return (
    <div className={cn("grid gap-3", className)} aria-busy={busy}>
      <div className={cn("relative", kind === "avatar" && "w-fit")}>
        {preview}
        {busy ? (
          <div
            className={cn(
              "absolute inset-0 flex items-center justify-center bg-canvas/60 backdrop-blur-[2px]",
              kind === "avatar" ? "rounded-full" : "rounded-card",
            )}
          >
            <LoaderCircle className="size-6 animate-spin text-ink" aria-hidden />
            <span className="sr-only" role="status">
              Uploading…
            </span>
          </div>
        ) : null}
      </div>

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        className="sr-only"
        disabled={busy}
        onChange={(event) => onFile(event.target.files?.[0])}
        aria-describedby={error ? `${inputId}-error` : undefined}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          {url ? copy[kind].change : copy[kind].add}
        </Button>
        {url ? (
          <Button variant="ghost" size="sm" disabled={busy} onClick={onRemove}>
            <Trash2 aria-hidden />
            Remove
          </Button>
        ) : null}
      </div>
      {error ? (
        <p id={`${inputId}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : (
        <p className="text-xs text-ink-muted">
          JPEG, PNG or WebP. We crop and resize it for you
          {kind === "avatar" ? " (square)" : " (wide, 3:1)"}.
        </p>
      )}
    </div>
  );
}
