"use client";

import { startTransition, useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogPanel, DialogSurface } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { updateItem, type ItemFormState } from "@/features/library/actions";
import {
  DETAIL_TEXT_MAX,
  detailFields,
  itemDetails,
  itemInsights,
} from "@/features/library/details";
import {
  statusesFor,
  ITEM_TYPES,
  itemTypeMeta,
  statusLabel,
  type ItemStatus,
  type ItemType,
} from "@/features/library/item-types";
import {
  ATTRIBUTION_MAX,
  NOTES_MAX,
  SOURCE_TITLE_MAX,
  SUMMARY_MAX,
  TEXT_MAX,
  TITLE_MAX,
} from "@/features/library/schema";
import { quoteAttribution, quoteSourceTitle, type LibraryItem } from "@/features/library/types";
import { callSave } from "@/lib/call-action";
import { useUnsavedWarning } from "@/lib/use-unsaved-warning";

/** Everything about a save that its owner can correct: its kind, its words and its details. */
export function EditItemDialog({
  item,
  onClose,
}: {
  item: LibraryItem | null;
  onClose: () => void;
}) {
  if (!item) return null;
  return (
    <DialogSurface open onClose={onClose} size="lg">
      <EditPanel key={item.id} item={item} onDone={onClose} />
    </DialogSurface>
  );
}

interface EditValues {
  type: ItemType;
  title: string;
  description: string;
  notes: string;
  status: ItemStatus;
  attribution: string;
  sourceTitle: string;
  summary: string;
}

const textLabels: Partial<Record<ItemType, string>> = { note: "Note", quote: "Quote" };

function EditPanel({ item, onDone }: { item: LibraryItem; onDone: () => void }) {
  const toast = useToast();
  // What the form opened with, to tell the server what wasn't touched.
  const [opened] = useState<{ values: EditValues; details: Record<string, string> }>(() => ({
    values: {
      type: item.type,
      title: item.title,
      description: item.description ?? "",
      notes: item.notes ?? "",
      status: item.status,
      attribution: quoteAttribution(item) ?? "",
      sourceTitle: quoteSourceTitle(item) ?? "",
      summary: itemInsights(item).summary ?? "",
    },
    // Lists are edited one entry per line.
    details: Object.fromEntries(
      Object.entries(itemDetails(item)).map(([key, value]) => [
        key,
        Array.isArray(value) ? value.join("\n") : value,
      ]),
    ),
  }));
  // Controlled fields keep what the user typed if the server rejects it.
  const [values, setValues] = useState<EditValues>(opened.values);
  const set = (key: keyof EditValues) => (value: string) =>
    setValues((current) => ({ ...current, [key]: value }));
  const [details, setDetails] = useState(opened.details);
  const dirty =
    (Object.keys(values) as (keyof EditValues)[]).some(
      (key) => values[key] !== opened.values[key],
    ) || Object.keys(details).some((key) => details[key] !== (opened.details[key] ?? ""));
  useUnsavedWarning(dirty);
  const fields = detailFields(values.type);
  const enrichable = values.type !== "note" && values.type !== "quote";

  const [state, formAction, isPending] = useActionState(
    async (prev: ItemFormState, formData: FormData): Promise<ItemFormState> => {
      for (const [key, value] of Object.entries(opened.values)) {
        if (values[key as keyof EditValues] === value) formData.append("kept", key);
      }
      for (const { key } of detailFields(values.type)) {
        if ((details[key] ?? "") === (opened.details[key] ?? "")) {
          formData.append("kept", `detail:${key}`);
        }
      }
      const result = await callSave(() => updateItem(prev, formData));
      if ("ok" in result) return { status: "error", message: result.error };
      if (result.status === "success") {
        toast({ title: "Changes saved", tone: "success" });
        startTransition(onDone);
      }
      return result;
    },
    { status: "idle" },
  );
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const meta = itemTypeMeta[values.type];

  return (
    <DialogPanel
      title="Edit details"
      action={formAction}
      footer={
        <>
          <Button variant="secondary" onClick={onDone} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? "Saving…" : "Save changes"}
          </Button>
        </>
      }
    >
      <div className="grid gap-5" aria-busy={isPending}>
        <input type="hidden" name="id" value={item.id} />
        {state.status === "error" && state.message ? (
          <p
            role="alert"
            className="rounded-control bg-danger-soft px-3.5 py-2.5 text-sm text-danger"
          >
            {state.message}
          </p>
        ) : null}

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Type" error={errors.type}>
            {(field) => (
              <Select
                {...field}
                name="type"
                value={values.type}
                onChange={(event) => set("type")(event.target.value)}
              >
                {ITEM_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {itemTypeMeta[type].label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {meta.status ? (
            <Field label="Status" error={errors.status}>
              {(field) => (
                <Select
                  {...field}
                  name="status"
                  value={values.status}
                  onChange={(event) => set("status")(event.target.value)}
                >
                  {statusesFor(values.type, item.status).map((status) => (
                    <option key={status} value={status}>
                      {statusLabel(values.type, status)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : (
            <input type="hidden" name="status" value={values.status} />
          )}
        </div>

        <Field label="Title" error={errors.title}>
          {(field) => (
            <Input
              {...field}
              name="title"
              value={values.title}
              maxLength={TITLE_MAX}
              onChange={(event) => set("title")(event.target.value)}
              data-autofocus
              required
            />
          )}
        </Field>

        <Field label={textLabels[values.type] ?? "Description"} error={errors.description}>
          {(field) => (
            <Textarea
              {...field}
              name="description"
              rows={5}
              value={values.description}
              maxLength={TEXT_MAX}
              onChange={(event) => set("description")(event.target.value)}
            />
          )}
        </Field>

        {values.type === "quote" ? (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Attribution" hint="Who said or wrote it." error={errors.attribution}>
              {(field) => (
                <Input
                  {...field}
                  name="attribution"
                  value={values.attribution}
                  maxLength={ATTRIBUTION_MAX}
                  onChange={(event) => set("attribution")(event.target.value)}
                />
              )}
            </Field>
            <Field label="Source" hint="The book, film or talk." error={errors.sourceTitle}>
              {(field) => (
                <Input
                  {...field}
                  name="sourceTitle"
                  value={values.sourceTitle}
                  maxLength={SOURCE_TITLE_MAX}
                  onChange={(event) => set("sourceTitle")(event.target.value)}
                />
              )}
            </Field>
          </div>
        ) : null}

        {enrichable ? (
          <Field label="Summary" hint="A short overview. Yours to rewrite." error={errors.summary}>
            {(field) => (
              <Textarea
                {...field}
                name="summary"
                rows={3}
                value={values.summary}
                maxLength={SUMMARY_MAX}
                onChange={(event) => set("summary")(event.target.value)}
              />
            )}
          </Field>
        ) : null}

        {fields.length ? (
          <fieldset className="grid gap-5">
            <legend className="mb-3 text-sm font-semibold text-ink">
              {itemTypeMeta[values.type].label} details
            </legend>
            <div className="grid gap-5 sm:grid-cols-2">
              {fields
                .filter((field) => field.kind === "text")
                .map((detail) => (
                  <Field key={detail.key} label={detail.label}>
                    {(field) => (
                      <Input
                        {...field}
                        name={`detail:${detail.key}`}
                        value={details[detail.key] ?? ""}
                        maxLength={DETAIL_TEXT_MAX}
                        onChange={(event) =>
                          setDetails((current) => ({
                            ...current,
                            [detail.key]: event.target.value,
                          }))
                        }
                      />
                    )}
                  </Field>
                ))}
            </div>
            {fields
              .filter((field) => field.kind === "list")
              .map((detail) => (
                <Field key={detail.key} label={detail.label} hint="One per line.">
                  {(field) => (
                    <Textarea
                      {...field}
                      name={`detail:${detail.key}`}
                      rows={4}
                      value={details[detail.key] ?? ""}
                      onChange={(event) =>
                        setDetails((current) => ({ ...current, [detail.key]: event.target.value }))
                      }
                    />
                  )}
                </Field>
              ))}
          </fieldset>
        ) : null}

        <Field label="Your note" hint="Only you can see it." error={errors.notes}>
          {(field) => (
            <Textarea
              {...field}
              name="notes"
              rows={3}
              value={values.notes}
              maxLength={NOTES_MAX}
              placeholder="Why did you save this?"
              onChange={(event) => set("notes")(event.target.value)}
            />
          )}
        </Field>
      </div>
    </DialogPanel>
  );
}
