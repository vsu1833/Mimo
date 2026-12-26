"use client";

import { ExternalLink } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogPanel } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { FieldErrors } from "@/features/auth/schemas";
import { PhotoCredit } from "@/features/library/components/photo-credit";
import { DETAIL_TEXT_MAX } from "@/features/library/details";
import { TITLE_MAX } from "@/features/library/schema";
import { createPlace } from "@/features/library/tracker-actions";
import { PlaceMap } from "@/features/places/components/place-map";
import { placeGroup } from "@/features/places/location";
import { readExtras } from "@/features/places/search/browser";
import type { FoundPlace, PlaceExtras } from "@/features/places/search/types";
import { callSave } from "@/lib/call-action";
import { placeLine } from "@/features/places/search/query";
import { reviewTake, type Take } from "@/features/reviews/schema";
import { TAKE_WORDS } from "@/features/reviews/words";
import { localToday } from "@/lib/local-day";
import { useTake } from "../use-take";
import { NoteField, SaveFooter } from "./form-parts";
import type { PlaceValues, SavedPlace } from "./place-form";
import { TakePart, takeFooter } from "./take-part";

const known = new Map<string, PlaceExtras>();

/** What was found as the form's values; what isn't known stays empty. */
export function valuesOf(place: FoundPlace, extras: PlaceExtras | null): PlaceValues {
  const short = (value: string | null | undefined) => (value ?? "").slice(0, DETAIL_TEXT_MAX);
  return {
    title: place.name.slice(0, TITLE_MAX),
    place_category: short(place.category),
    address: short(place.address),
    city: short(place.city),
    region: short(place.region),
    latitude: place.lat.toFixed(5),
    longitude: place.lng.toFixed(5),
    website: short(place.website ?? extras?.website),
    phone: place.phone ?? extras?.phone ?? "",
    hours: short(place.hours ?? extras?.hours),
    notes: "",
  };
}

/** A place that was found: its photo, where it is and how to reach it. */
export function PlaceReview({
  place,
  reviewing = false,
  onBack,
  onClose,
  onSaved,
  onEdit,
}: {
  place: FoundPlace;
  /** They came to share how it was. */
  reviewing?: boolean;
  onBack: () => void;
  onClose: () => void;
  onSaved: (saved: SavedPlace) => void;
  /** Something about it needs changing first. */
  onEdit: (values: PlaceValues, take: Take, errors?: FieldErrors) => void;
}) {
  const [extras, setExtras] = useState<PlaceExtras | null>(() => known.get(place.key) ?? null);
  const [broken, setBroken] = useState(false);
  const [note, setNote] = useState("");
  const mine = useTake(place.key, reviewing ? reviewTake(localToday()) : undefined);
  const footer = takeFooter(mine, "place");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (known.has(place.key)) return;
    const reading = new AbortController();
    void readExtras(place, reading.signal).then((read) => {
      if (reading.signal.aborted) return;
      known.set(place.key, read);
      setExtras(read);
    });
    return () => reading.abort();
  }, [place]);

  const photo = broken ? null : extras?.photo;
  const website = place.website ?? extras?.website;
  const facts = [
    ["Phone", place.phone ?? extras?.phone],
    ["Hours", place.hours ?? extras?.hours],
    ["Website", website?.replace(/^https?:\/\/(www\.)?|\/$/g, "")],
  ].filter(([, value]) => value);
  const where = placeLine(place);

  async function save() {
    if (pending || footer.disabled) return;
    setPending(true);
    setError(undefined);
    const values = { ...valuesOf(place, extras), notes: note };
    const result = await callSave(() =>
      createPlace(
        { ...values, description: "" },
        { osm: place.osm, website: place.website },
        mine.settled(),
      ),
    );
    setPending(false);
    if (result.ok) {
      mine.forget();
      onSaved({ ...result, title: values.title });
    }
    // Whatever is wrong with it can be put right in the form.
    else if (result.fieldErrors) onEdit(values, mine.take, result.fieldErrors);
    else setError(result.error);
  }

  return (
    <DialogPanel
      title={reviewing ? TAKE_WORDS.place.ask : "Add this place?"}
      onBack={onBack}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      footer={<SaveFooter {...footer} ready pending={pending} error={error} onCancel={onClose} />}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-lg leading-snug font-semibold tracking-tight break-words text-ink">
            {place.name}
          </p>
          <p className="mt-0.5 text-sm break-words text-ink-muted">
            {[place.category, where].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={pending}
          onClick={() => onEdit({ ...valuesOf(place, extras), notes: note }, mine.take)}
        >
          Edit details
        </Button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {!extras ? (
          <Skeleton className="aspect-[4/3] w-full rounded-card" aria-label="Looking for a photo" />
        ) : photo ? (
          <figure>
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-card bg-surface-muted">
              <Image
                src={photo.url}
                alt={`Photo of ${place.name}`}
                fill
                unoptimized
                referrerPolicy="no-referrer"
                sizes="(min-width: 640px) 20rem, 100vw"
                className="object-cover"
                onError={() => setBroken(true)}
              />
            </div>
            <PhotoCredit credit={{ text: photo.credit, url: photo.link }} className="mt-1.5" />
          </figure>
        ) : null}
        <PlaceMap
          label={`Where ${place.name} is`}
          places={[
            {
              id: place.key,
              title: place.name,
              lat: place.lat,
              lng: place.lng,
              group: placeGroup(place.category),
              visited: false,
            },
          ]}
          selectedId={place.key}
          embedded
          className={
            extras && !photo
              ? "h-52 w-full overflow-hidden rounded-card border border-line sm:col-span-2"
              : "aspect-[4/3] w-full overflow-hidden rounded-card border border-line"
          }
        />
      </div>

      {facts.length ? (
        <dl className="mt-4 grid gap-1.5 text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="flex gap-3">
              <dt className="w-16 shrink-0 text-ink-muted">{label}</dt>
              <dd className="min-w-0 break-words text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="mt-4 grid gap-3">
        {extras && !photo ? (
          <p className="text-sm text-ink-muted">
            There&apos;s no free photo of this place. You can add your own after saving.
          </p>
        ) : null}
        <TakePart type="place" state={mine} disabled={pending} />
        <NoteField value={note} onChange={setNote} disabled={pending} />
        <p className="text-xs text-ink-subtle">
          From{" "}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline decoration-line-strong underline-offset-2 hover:decoration-ink"
          >
            OpenStreetMap
            <ExternalLink className="size-3" aria-hidden />
          </a>{" "}
          and Overture Maps. Check opening hours before you go.
        </p>
      </div>
    </DialogPanel>
  );
}
