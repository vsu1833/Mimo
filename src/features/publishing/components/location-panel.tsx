"use client";

import { Eye, Lock, MapPinOff } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { DialogPanel } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { SpotPicker } from "@/features/places/components/spot-picker";
import { placeGroup, type Coordinates } from "@/features/places/location";
import { unreachable, whyUnanswered } from "@/lib/call-action";
import {
  loadLocationSharing,
  shareLocation,
  stopSharingLocation,
  type LocationSharing,
} from "../location-actions";

const sameSpot = (a: Coordinates | null, b: Coordinates | null) =>
  Boolean(a && b && a.lat.toFixed(5) === b.lat.toFixed(5) && a.lng.toFixed(5) === b.lng.toFixed(5));

/**
 * Lets the owner of a place recommendation share its map location, move it or
 * stop sharing it. Off until they press Share, with the spot on screen.
 */
export function LocationPanel({
  publicationId,
  onDone,
  onBack,
  onClose,
}: {
  publicationId: string;
  /** Called with what's public now: a spot, or null once sharing is off. */
  onDone: (location: Coordinates | null) => void;
  /** When it's a step inside another dialog. */
  onBack?: () => void;
  onClose: () => void;
}) {
  const [state, setState] = useState<
    { ok: true; sharing: LocationSharing } | { ok: false; error: string } | null
  >(null);

  useEffect(() => {
    let live = true;
    loadLocationSharing(publicationId)
      .catch((error: unknown) => ({ ok: false as const, error: whyUnanswered(error) }))
      .then((result) => {
        if (live) setState(result);
      });
    return () => {
      live = false;
    };
  }, [publicationId]);

  if (state?.ok) {
    return (
      <Spot
        publicationId={publicationId}
        sharing={state.sharing}
        onDone={onDone}
        onBack={onBack}
        onClose={onBack ?? onClose}
      />
    );
  }
  return (
    <DialogPanel title="Map location" onBack={onBack}>
      {state ? (
        <Notice tone="error">{state.error}</Notice>
      ) : (
        <div role="status" aria-label="Checking what's shared" className="grid gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="aspect-[4/3] w-full rounded-card sm:aspect-[16/9]" />
        </div>
      )}
    </DialogPanel>
  );
}

function Spot({
  publicationId,
  sharing,
  onDone,
  onBack,
  onClose,
}: {
  publicationId: string;
  sharing: LocationSharing;
  onDone: (location: Coordinates | null) => void;
  onBack?: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  // Only what's already public is filled in. The private pin has to be chosen.
  const [spot, setSpot] = useState<Coordinates | null>(sharing.shared);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { shared, saved } = sharing;
  const moved = Boolean(shared && spot && !sameSpot(shared, spot));

  const run = (
    action: () => Promise<{ ok: true; location?: Coordinates } | { ok: false; error: string }>,
    message: { title: string; description: string },
  ) =>
    startTransition(async () => {
      setError(null);
      const result = await action().catch(unreachable);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast({ ...message, tone: "success" });
      onDone(result.location ?? null);
    });

  return (
    <DialogPanel
      title={shared ? "Public location" : "Share its location"}
      description={
        <>
          {shared ? "Anyone" : "If you share it, anyone"} can see exactly where the pin is: on this
          recommendation, and on any public map it&apos;s added to, also other people&apos;s.
          Don&apos;t share a home or anywhere private.
        </>
      }
      onBack={onBack}
      footer={
        <>
          {shared ? (
            <Button
              variant="ghost"
              className="mr-auto"
              disabled={pending}
              onClick={() =>
                run(() => stopSharingLocation(publicationId), {
                  title: "Location no longer shared",
                  description: "It's gone from the post and every map.",
                })
              }
            >
              <MapPinOff aria-hidden />
              Stop sharing
            </Button>
          ) : null}
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            {shared && !moved ? "Close" : "Cancel"}
          </Button>
          {shared && !moved ? null : (
            <Button
              disabled={pending || !spot}
              onClick={() =>
                spot &&
                run(() => shareLocation(publicationId, spot), {
                  title: shared ? "Public location moved" : "Location shared",
                  description: sharing.published
                    ? "Anyone can see it, and it can be pinned on public maps."
                    : "It shows once the post is shared.",
                })
              }
            >
              {pending ? "Saving…" : shared ? "Save new spot" : "Share this location"}
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-3">
        <SpotPicker
          label="Choose the public location"
          spot={spot}
          title={sharing.title}
          group={placeGroup(sharing.category)}
          suggestion={sharing.title}
          offer={saved && !sameSpot(saved, spot) ? { label: "Use my own pin", spot: saved } : null}
          onPick={(next) => {
            setSpot(next);
            setError(null);
          }}
        />
        <p className="flex items-start gap-2 text-[0.8125rem] leading-relaxed text-ink-muted">
          {shared ? (
            <Eye className="mt-0.5 size-4 shrink-0" aria-hidden />
          ) : (
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          )}
          <span aria-live="polite">
            {shared
              ? moved
                ? "The old spot stays public until you save."
                : sharing.published
                  ? "This location is public. You can stop at any time, and it disappears everywhere at once."
                  : "It shows once the post is shared again."
              : "Not shared yet. You can stop sharing at any time, and it disappears everywhere at once."}
          </span>
        </p>
        {error ? <Notice tone="error">{error}</Notice> : null}
      </div>
    </DialogPanel>
  );
}
