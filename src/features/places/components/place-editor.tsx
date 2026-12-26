"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { DialogPanel, DialogSurface } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import type { FieldErrors } from "@/features/auth/schemas";
import { itemDetails } from "@/features/library/details";
import { updatePlace } from "@/features/library/tracker-actions";
import type { LibraryItem } from "@/features/library/types";
import { callSave } from "@/lib/call-action";
import { unchangedFields } from "@/lib/unchanged";
import { PLACE_CATEGORIES } from "../location";

type Values = Record<
  | "title"
  | "description"
  | "notes"
  | "place_category"
  | "address"
  | "city"
  | "region"
  | "latitude"
  | "longitude"
  | "website"
  | "phone"
  | "hours",
  string
>;

/** Edit a place's name, details, location and notes. */
export function PlaceEditor({ item, onClose }: { item: LibraryItem; onClose: () => void }) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [opened] = useState<Values>(() => {
    const details = itemDetails(item);
    const detail = (key: string) =>
      typeof details[key] === "string" ? (details[key] as string) : "";
    return {
      title: item.title,
      description: item.description ?? "",
      notes: item.notes ?? "",
      place_category: detail("place_category"),
      address: detail("address"),
      city: detail("city"),
      region: detail("region"),
      latitude: detail("latitude"),
      longitude: detail("longitude"),
      website: detail("website"),
      phone: detail("phone"),
      hours: detail("hours"),
    };
  });
  const [values, setValues] = useState(opened);
  const pinned = Boolean(opened.latitude && opened.longitude);

  const set = (name: keyof Values) => (value: string) =>
    setValues((current) => ({ ...current, [name]: value }));

  function submit() {
    setErrors({});
    setError(null);
    startTransition(async () => {
      const result = await callSave(() =>
        updatePlace(item.id, values, unchangedFields(opened, values)),
      );
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        setError(result.error);
        return;
      }
      toast({ title: "Place saved", tone: "success" });
      onClose();
    });
  }

  const field = (
    name: keyof Values,
    label: string,
    options: {
      placeholder?: string;
      hint?: string;
      inputMode?: "tel" | "url";
      list?: string;
    } = {},
  ) => (
    <Field label={label} error={errors[name]} hint={options.hint}>
      {(props) => (
        <Input
          {...props}
          value={values[name]}
          placeholder={options.placeholder}
          inputMode={options.inputMode}
          list={options.list}
          autoComplete="off"
          onChange={(event) => set(name)(event.target.value)}
        />
      )}
    </Field>
  );

  return (
    <DialogSurface open onClose={onClose} size="lg">
      <DialogPanel
        title="Edit place"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save place"}
            </Button>
          </>
        }
      >
        <div className="grid gap-5">
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            {field("title", "Name")}
            {field("place_category", "Category", {
              placeholder: "Restaurant, café, hotel…",
              list: "place-categories",
            })}
          </div>
          <datalist id="place-categories">
            {PLACE_CATEGORIES.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
          <Field label="Description" error={errors.description}>
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                value={values.description}
                onChange={(event) => set("description")(event.target.value)}
              />
            )}
          </Field>

          <div className="grid gap-4 border-t border-line pt-5">
            {field("address", "Street address")}
            <div className="grid gap-4 sm:grid-cols-2">
              {field("city", "City")}
              {field("region", "Region or country")}
            </div>
            <p className="-mt-1 text-[0.8125rem] text-ink-muted">
              This doesn&apos;t change the map. “{pinned ? "Move the pin" : "Put it on the map"}” on
              its page does.
            </p>
          </div>

          <div className="grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
            {field("phone", "Phone", { inputMode: "tel" })}
            {field("website", "Website", { placeholder: "example.com", inputMode: "url" })}
            <div className="sm:col-span-2">
              {field("hours", "Opening hours", { placeholder: "Tue–Sun 12–23" })}
            </div>
          </div>

          <div className="border-t border-line pt-5">
            <Field label="Private notes" hint="Only you can see these." error={errors.notes}>
              {(props) => (
                <Textarea
                  {...props}
                  rows={3}
                  value={values.notes}
                  placeholder="What to order, who recommended it…"
                  onChange={(event) => set("notes")(event.target.value)}
                />
              )}
            </Field>
          </div>
        </div>
      </DialogPanel>
    </DialogSurface>
  );
}
