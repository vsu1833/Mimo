"use client";

import { Plus } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button, buttonClasses, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { unreachable } from "@/lib/call-action";
import { createMap } from "../actions";
import { isMapCategory, MAP_CATEGORIES, mapCategoryMeta, type MapCategory } from "../categories";
import { MAP_DESCRIPTION_MAX, MAP_DESTINATION_MAX, MAP_TITLE_MAX } from "../schema";
import { mapEditorPath } from "../types";

/** What a map is about and where, used when starting one and in the editor. */
export function MapInfoFields({
  category,
  destination,
  onChange,
}: {
  category: MapCategory | null;
  destination: string;
  onChange: (change: { category?: MapCategory; destination?: string }) => void;
}) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Category">
        {(props) => (
          <Select
            {...props}
            required
            value={category ?? ""}
            onChange={(event) => {
              const { value } = event.target;
              if (isMapCategory(value)) onChange({ category: value });
            }}
          >
            {category ? null : (
              <option value="" disabled>
                Choose one
              </option>
            )}
            {MAP_CATEGORIES.map((id) => (
              <option key={id} value={id}>
                {mapCategoryMeta[id].label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Destination (optional)" hint="A city, region or country.">
        {(props) => (
          <Input
            {...props}
            value={destination}
            maxLength={MAP_DESTINATION_MAX}
            autoComplete="off"
            placeholder="Goa, India"
            onChange={(event) => onChange({ destination: event.target.value })}
          />
        )}
      </Field>
    </div>
  );
}

function NewMapForm({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<MapCategory | null>(null);
  const [destination, setDestination] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!category) return;
    setError(null);
    startTransition(async () => {
      const result = await createMap({ title, description, category, destination }).catch(
        unreachable,
      );
      if (result.ok) router.push(mapEditorPath(result.id) as Route);
      else setError(result.error);
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-5">
      <Field label="Title">
        {(props) => (
          <Input
            {...props}
            data-autofocus
            value={title}
            maxLength={MAP_TITLE_MAX}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Best cafés in Goa"
          />
        )}
      </Field>
      <Field label="Description (optional)">
        {(props) => (
          <Textarea
            {...props}
            rows={3}
            value={description}
            maxLength={MAP_DESCRIPTION_MAX}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What these places have in common, and who they're for"
          />
        )}
      </Field>
      <MapInfoFields
        category={category}
        destination={destination}
        onChange={(change) => {
          if (change.category) setCategory(change.category);
          if (change.destination !== undefined) setDestination(change.destination);
        }}
      />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !title.trim() || !category}>
          {pending ? "Creating…" : "Choose places"}
        </Button>
      </div>
    </form>
  );
}

/** Starts a map. Signed-out visitors are asked to log in first. */
export function NewMapButton({
  variant,
  size,
  signedIn = true,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  signedIn?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!signedIn) {
    return (
      <Link href={"/login?next=%2Fmaps" as Route} className={buttonClasses({ variant, size })}>
        <Plus aria-hidden />
        Create a map
      </Link>
    );
  }
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Create a map
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Create a map"
        description="Gather places people have shared into a map. Only you can see it until you publish."
      >
        <NewMapForm onClose={() => setOpen(false)} />
      </Dialog>
    </>
  );
}
