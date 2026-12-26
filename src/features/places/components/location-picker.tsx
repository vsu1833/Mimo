"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { itemDetails } from "@/features/library/details";
import { setPlaceLocation } from "@/features/library/tracker-actions";
import type { LibraryItem } from "@/features/library/types";
import { callSave } from "@/lib/call-action";
import type { Coordinates, PlaceGroup } from "../location";
import { SpotPicker } from "./spot-picker";

/** Put a place on the private map, by its name or by tapping where it is. */
export function LocationPicker({
  item,
  initial,
  group,
  onClose,
}: {
  item: LibraryItem;
  initial: Coordinates | null;
  group: PlaceGroup;
  onClose: () => void;
}) {
  const toast = useToast();
  const [spot, setSpot] = useState<Coordinates | null>(initial);
  const [pending, startTransition] = useTransition();
  const { city } = itemDetails(item);

  const save = (location: Coordinates | null) =>
    startTransition(async () => {
      const result = await callSave(() => setPlaceLocation(item.id, location));
      if (!result.ok) {
        toast({ title: "Couldn't save the location", description: result.error, tone: "error" });
        return;
      }
      toast({ title: location ? "Pinned on your map" : "Removed from your map" });
      onClose();
    });

  return (
    <Dialog
      open
      onClose={onClose}
      title={initial ? "Move the pin" : "Put it on the map"}
      size="lg"
      footer={
        <>
          {initial ? (
            <Button
              variant="ghost"
              className="mr-auto"
              disabled={pending}
              onClick={() => save(null)}
            >
              Remove pin
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button disabled={pending || !spot} onClick={() => spot && save(spot)}>
            {pending ? "Saving…" : "Save location"}
          </Button>
        </>
      }
    >
      <SpotPicker
        spot={spot}
        title={item.title}
        group={group}
        suggestion={[item.title, typeof city === "string" ? city : null].filter(Boolean).join(", ")}
        onPick={setSpot}
      />
    </Dialog>
  );
}
