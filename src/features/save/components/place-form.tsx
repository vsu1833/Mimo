"use client";

import { useState } from "react";
import { DialogPanel } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import type { FieldErrors } from "@/features/auth/schemas";
import { DETAIL_TEXT_MAX } from "@/features/library/details";
import { TITLE_MAX } from "@/features/library/schema";
import { createPlace } from "@/features/library/tracker-actions";
import { SpotPicker } from "@/features/places/components/spot-picker";
import { PLACE_CATEGORIES, placeCoordinates, placeGroup } from "@/features/places/location";
import { reviewTake, type Take } from "@/features/reviews/schema";
import type { ShareResult } from "@/features/reviews/share";
import { callSave } from "@/lib/call-action";
import { localToday } from "@/lib/local-day";
import { useDraft } from "../drafts";
import { useTake } from "../use-take";
import { NoteField, OptionalField, revealFirstError, SaveFooter } from "./form-parts";
import { TakePart, takeFooter } from "./take-part";

const EMPTY = {
  title: "",
  place_category: "",
  address: "",
  city: "",
  region: "",
  latitude: "",
  longitude: "",
  website: "",
  phone: "",
  hours: "",
  notes: "",
};
export type PlaceValues = typeof EMPTY;
export type SavedPlace = {
  id: string;
  title: string;
  existing: boolean;
  updated?: boolean;
  photoLater?: boolean;
} & Partial<ShareResult>;

/** A place typed in by hand: only its name is needed. */
export function PlaceForm({
  start,
  startErrors = {},
  startTake,
  reviewing = false,
  found,
  onBack,
  onClose,
  onSaved,
}: {
  start: Partial<PlaceValues>;
  startErrors?: FieldErrors;
  /** What was said about it already, before its details needed a change. */
  startTake?: Take;
  /** They came to share how it was. */
  reviewing?: boolean;
  /** Where its photo can be read, when it came from a search. */
  found: { osm: string | null; website: string | null } | null;
  onBack: () => void;
  onClose: () => void;
  onSaved: (saved: SavedPlace) => void;
}) {
  // What was found starts afresh; what's typed by hand is kept as a draft.
  const draft = useDraft(found ? `place:${start.title}` : "place", EMPTY);
  const [values, setValues] = useState<PlaceValues>(() => ({
    ...draft.values,
    ...Object.fromEntries(Object.entries(start).filter(([, value]) => value)),
  }));
  const [errors, setErrors] = useState<FieldErrors>(startErrors);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const spot = placeCoordinates(values);
  const mine = useTake(
    found ? `edited:${start.title}` : "place",
    startTake ?? (reviewing ? reviewTake(localToday()) : undefined),
  );
  const footer = takeFooter(mine, "place");

  const change = (next: Partial<PlaceValues>) => {
    setValues((current) => ({ ...current, ...next }));
    draft.set({ ...values, ...next });
    setErrors((current) =>
      Object.fromEntries(Object.entries(current).filter(([name]) => !(name in next))),
    );
  };

  async function save() {
    if (pending || footer.disabled) return;
    if (!values.title.trim()) {
      setErrors({ title: "Give the place a name." });
      revealFirstError();
      return;
    }
    setPending(true);
    setErrors({});
    setError(undefined);
    const result = await callSave(() =>
      createPlace({ ...values, description: "" }, found, mine.settled()),
    );
    setPending(false);
    if (result.ok) {
      draft.forget();
      mine.forget();
      onSaved({ ...result, title: values.title.trim() });
      return;
    }
    setError(result.error);
    if (result.fieldErrors) {
      setErrors(result.fieldErrors);
      revealFirstError();
    }
  }

  const field = (
    name: keyof PlaceValues,
    label: string,
    options: Partial<React.ComponentProps<typeof Input>> = {},
  ) => (
    <Field label={label} error={errors[name]}>
      {(props) => (
        <Input
          {...props}
          maxLength={DETAIL_TEXT_MAX}
          autoComplete="off"
          disabled={pending}
          {...options}
          value={values[name]}
          onChange={(event) => change({ [name]: event.target.value })}
        />
      )}
    </Field>
  );

  return (
    <DialogPanel
      title={found ? "Edit before saving" : "Add a place"}
      description={found ? undefined : "Only the name is needed. The rest can wait."}
      onBack={onBack}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      footer={<SaveFooter {...footer} pending={pending} error={error} onCancel={onClose} />}
    >
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {field("title", "Name", { maxLength: TITLE_MAX, autoFocus: true })}
          {field("place_category", "Category", {
            placeholder: "Restaurant, café, hotel…",
            list: "place-form-categories",
          })}
        </div>
        <datalist id="place-form-categories">
          {PLACE_CATEGORIES.map((category) => (
            <option key={category} value={category} />
          ))}
        </datalist>
        {field("address", "Street address")}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("city", "City")}
          {field("region", "Region or country")}
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-ink">
            Where it is <span className="font-normal text-ink-muted">(optional)</span>
          </p>
          <SpotPicker
            spot={spot}
            title={values.title.trim() || "New place"}
            group={placeGroup(values.place_category)}
            suggestion={[values.title.trim(), values.city.trim()].filter(Boolean).join(", ")}
            onPick={({ lat, lng }) =>
              change({ latitude: lat.toFixed(5), longitude: lng.toFixed(5) })
            }
          />
        </div>
        <OptionalField
          label="Add phone, website and hours"
          filled={Boolean(
            values.phone ||
            values.website ||
            values.hours ||
            errors.phone ||
            errors.website ||
            errors.hours,
          )}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {field("phone", "Phone", { inputMode: "tel" })}
            {field("website", "Website", { placeholder: "example.com", inputMode: "url" })}
          </div>
          {field("hours", "Opening hours", { placeholder: "Tue–Sun 12–23" })}
        </OptionalField>
        <TakePart type="place" state={mine} disabled={pending} />
        <NoteField
          value={values.notes}
          onChange={(notes) => change({ notes })}
          disabled={pending}
          error={errors.notes}
        />
      </div>
    </DialogPanel>
  );
}
