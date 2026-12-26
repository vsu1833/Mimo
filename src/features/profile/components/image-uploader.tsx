"use client";

import { LoaderCircle } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { useToast } from "@/components/ui/toast";
import { callAction } from "@/lib/call-action";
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
        const result = await callAction(() => setProfileImage(kind, path));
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
      const result = await callAction(() => removeProfileImage(kind));
      if (result.ok) {
        setUrl(null);
        onChange?.(null);
        toast({ title: `${copy[kind].label} removed` });
      } else {
        setError(result.error);
      }
    });
  };

  const avatar = kind === "avatar";
  const text = copy[kind];
  const input = (
    <input
      ref={inputRef}
      id={inputId}
      type="file"
      accept={ACCEPTED_IMAGE_TYPES}
      className="sr-only"
      disabled={busy}
      aria-label={url ? text.change : text.add}
      tabIndex={-1}
      onChange={(event) => onFile(event.target.files?.[0])}
      aria-describedby={error ? `${inputId}-error` : undefined}
    />
  );
  const wait = busy ? (
    <span
      className={cn(
        "absolute inset-0 flex items-center justify-center bg-canvas/70",
        avatar ? "rounded-full" : "rounded-card",
      )}
    >
      <LoaderCircle className="size-5 animate-spin text-ink" aria-hidden />
      <span className="sr-only" role="status">
        Uploading…
      </span>
    </span>
  ) : null;
  const buttons = (
    <div className={cn("grid gap-1.5", avatar && "content-center")}>
      <p className="text-sm font-medium text-ink">{text.label}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          {url ? text.change : text.add}
        </Button>
        {url ? (
          <Button variant="ghost" size="sm" disabled={busy} onClick={onRemove}>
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
          JPEG, PNG or WebP, cropped to {avatar ? "a square" : "a wide band"}.
        </p>
      )}
    </div>
  );

  return (
    <div
      className={cn(avatar ? "flex items-center gap-5" : "grid gap-3", className)}
      aria-busy={busy}
    >
      {avatar ? (
        <div className="relative shrink-0">
          <Avatar name={name} src={url} size="xl" />
          {wait}
        </div>
      ) : url ? (
        <div className="relative aspect-[3/1] w-full overflow-hidden rounded-card bg-surface-muted">
          <Photo src={url} fill sizes="(min-width: 1024px) 44rem, 100vw" className="object-cover" />
          {wait}
        </div>
      ) : null}
      {input}
      {buttons}
    </div>
  );
}
