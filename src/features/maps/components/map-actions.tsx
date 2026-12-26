"use client";

import { Bookmark } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { useSignInHref } from "@/features/auth/use-sign-in-href";
import { unreachable } from "@/lib/call-action";
import { pagesOutdated } from "@/lib/kept-pages";
import { cn } from "@/lib/utils";
import { setMapSaved } from "../actions";
import { mapSavedChanged, savedSince } from "../saved-store";

/** Keeps a map in the viewer's library, or takes it out again. */
export function SaveMapButton({
  mapId,
  title,
  saved: initial,
  asOf,
  signedIn,
}: {
  mapId: string;
  title: string;
  /** Whether it was saved when the page was read… */
  saved: boolean;
  /** …and when that was (the server's time, in ms). */
  asOf: number;
  signedIn: boolean;
}) {
  const toast = useToast();
  const signIn = useSignInHref();
  const [saved, setSaved] = useState(() => savedSince(mapId, initial, asOf));
  const [pending, startTransition] = useTransition();

  if (!signedIn) {
    return (
      <Link href={signIn} aria-label={`Save map: ${title}`} className={buttonClasses()}>
        <Bookmark aria-hidden />
        Save map
      </Link>
    );
  }

  const toggle = () => {
    const wanted = !saved;
    setSaved(wanted);
    startTransition(async () => {
      const result = await setMapSaved(mapId, wanted).catch(unreachable);
      if (!result.ok) {
        setSaved(!wanted);
        toast({ title: "That didn't work", description: result.error, tone: "error" });
        return;
      }
      setSaved(result.saved);
      mapSavedChanged(mapId, result.saved, result.at);
      pagesOutdated();
      toast(
        result.saved
          ? { title: "Map saved", description: "Find it any time under Saved maps." }
          : { title: "Removed from your saved maps" },
      );
    });
  };

  return (
    <Button
      variant={saved ? "secondary" : "primary"}
      aria-pressed={saved}
      aria-label={saved ? `Saved: ${title}` : `Save map: ${title}`}
      disabled={pending}
      onClick={toggle}
    >
      <Bookmark className={cn(saved && "fill-current")} aria-hidden />
      {saved ? "Saved" : "Save map"}
    </Button>
  );
}

export function DeleteMapDialog({
  open,
  onClose,
  onConfirm,
  title,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
}) {
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      onConfirm={onConfirm}
      title="Delete this map?"
      description={`“${title}”, its groups and your notes will be deleted and its link will stop working. The places stay: your saved ones, and everyone's posts.`}
      confirmLabel="Delete permanently"
      tone="danger"
    />
  );
}
