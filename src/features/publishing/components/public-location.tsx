import { MapPinOff } from "lucide-react";
import { panelTitle } from "@/components/layout/panel";
import { PlaceMap } from "@/features/places/components/place-map";
import { placeGroup, type Coordinates } from "@/features/places/location";
import type { PublicRecommendation } from "../types";
import { LocationSharingButton } from "./location-sharing";

/**
 * Where a recommended place is, only when its owner shares that. Visitors see
 * nothing about it otherwise; the owner gets the switch.
 */
export function PublicLocation({
  recommendation: rec,
  location,
  isOwner,
}: {
  recommendation: PublicRecommendation;
  location: Coordinates | null;
  isOwner: boolean;
}) {
  if (!location && !isOwner) return null;
  const category = rec.details.place_category;
  return (
    <section aria-labelledby="location-heading">
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h2 id="location-heading" className={panelTitle}>
          On the map
        </h2>
        {isOwner && location ? (
          <LocationSharingButton publicationId={rec.id} shared variant="ghost" />
        ) : null}
      </div>
      {location ? (
        <PlaceMap
          embedded
          label={`Map showing ${rec.title}`}
          places={[
            {
              id: rec.id,
              title: rec.title,
              ...location,
              group: placeGroup(typeof category === "string" ? category : null),
              visited: false,
            },
          ]}
          className="mt-2 aspect-[4/3] w-full overflow-hidden rounded-card border border-line"
        />
      ) : (
        <div className="mt-1 grid justify-items-start gap-3 text-sm text-ink-muted">
          <p className="flex min-w-0 items-start gap-2">
            <MapPinOff className="mt-0.5 size-4 shrink-0" aria-hidden />
            Where it is stays private, and only you see this note.
          </p>
          <LocationSharingButton publicationId={rec.id} shared={false} />
        </div>
      )}
    </section>
  );
}
