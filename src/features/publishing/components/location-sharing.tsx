"use client";

import { MapPin } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { DialogSurface } from "@/components/ui/dialog";
import type { Coordinates } from "@/features/places/location";

// Brings the map with it, so it's only loaded when someone opens it.
const LocationPanel = dynamic(() => import("./location-panel").then((m) => m.LocationPanel));

/** Where a recommended place is: sharing it, moving it, or stopping. */
export function LocationSharingDialog({
  publicationId,
  onClose,
  onChange,
}: {
  /** Null while closed. */
  publicationId: string | null;
  onClose: () => void;
  onChange?: (location: Coordinates | null) => void;
}) {
  return (
    <DialogSurface open={Boolean(publicationId)} onClose={onClose} size="lg" described>
      {publicationId ? (
        <LocationPanel
          key={publicationId}
          publicationId={publicationId}
          onClose={onClose}
          onDone={(location) => {
            onChange?.(location);
            onClose();
          }}
        />
      ) : null}
    </DialogSurface>
  );
}

/** Opens the dialog for one of the owner's place recommendations. */
export function LocationSharingButton({
  publicationId,
  shared,
  variant = "secondary",
  size = "sm",
}: {
  publicationId: string;
  shared: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        {shared ? null : <MapPin aria-hidden />}
        {shared ? "Change" : "Share its location"}
        {shared ? <span className="sr-only"> the shared location</span> : null}
      </Button>
      <LocationSharingDialog
        publicationId={open ? publicationId : null}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
