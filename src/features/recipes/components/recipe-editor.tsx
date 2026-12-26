"use client";

import { ArrowDown, ArrowUp, Ellipsis, Plus, Trash2, X } from "lucide-react";
import { useState, useTransition, type ClipboardEvent, type MouseEvent } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { DialogPanel, DialogSurface } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { DropdownMenu } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import type { FieldErrors } from "@/features/auth/schemas";
import { itemDetails } from "@/features/library/details";
import { updateRecipe } from "@/features/library/tracker-actions";
import type { LibraryItem } from "@/features/library/types";
import { callSave } from "@/lib/call-action";
import { refocus } from "@/lib/refocus";
import { unchangedFields } from "@/lib/unchanged";
import { joinIngredient, parseIngredient } from "../ingredients";

interface Row {
  key: number;
  quantity: string;
  text: string;
}

/** Stable keys for rows while they're added, removed and reordered. */
let rowKey = 0;
const newRow = (text = "", quantity = ""): Row => ({ key: ++rowKey, quantity, text });

const ingredientRow = (line: string) => {
  const { quantity, name } = parseIngredient(line);
  return newRow(name || line, quantity);
};

/** The button beside it goes away with its row; the next row's takes the focus. */
function focusNextRow({ currentTarget: button }: MouseEvent<HTMLButtonElement>) {
  const row = button.closest("li");
  const list = row?.parentElement;
  const next = (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector("button");
  const add = list?.parentElement?.querySelector<HTMLElement>("[data-add]");
  requestAnimationFrame(() => (next ?? add)?.focus());
}

/** Edit everything about a recipe, including each ingredient and step. */
export function RecipeEditor({ item, onClose }: { item: LibraryItem; onClose: () => void }) {
  const toast = useToast();
  const details = itemDetails(item);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [opened] = useState(() => ({
    title: item.title,
    description: item.description ?? "",
    notes: item.notes ?? "",
    servings: (details.servings as string) ?? "",
    prep_time: (details.prep_time as string) ?? "",
    cook_time: (details.cook_time as string) ?? "",
    total_time: (details.total_time as string) ?? "",
    cuisine: (details.cuisine as string) ?? "",
  }));
  const [values, setValues] = useState(opened);
  const [ingredients, setIngredients] = useState<Row[]>(() =>
    ((details.ingredients as string[]) ?? []).map(ingredientRow),
  );
  const [steps, setSteps] = useState<Row[]>(() =>
    ((details.instructions as string[]) ?? []).map((text) => newRow(text)),
  );
  // Compared on saving, so lists nobody touched aren't written back.
  const [openedLists] = useState({ ingredients, instructions: steps });
  /** The row that was just added, which starts with the cursor in it. */
  const [added, setAdded] = useState<number | null>(null);

  const set = (name: keyof typeof values) => (value: string) =>
    setValues((current) => ({ ...current, [name]: value }));
  const change = (setRows: typeof setSteps, key: number, next: Partial<Row>) =>
    setRows((rows) => rows.map((row) => (row.key === key ? { ...row, ...next } : row)));
  const remove = (setRows: typeof setSteps, key: number) =>
    setRows((rows) => rows.filter((row) => row.key !== key));

  /** Puts new rows after this one, or at the end. */
  function add(setRows: typeof setSteps, fresh: Row[] = [newRow()], after?: number) {
    setRows((rows) => {
      const at = rows.findIndex((row) => row.key === after);
      return at < 0 ? [...rows, ...fresh] : rows.toSpliced(at + 1, 0, ...fresh);
    });
    setAdded(fresh[fresh.length - 1].key);
  }

  /** A pasted list becomes a row for each of its lines. */
  function pasteIngredients(event: ClipboardEvent<HTMLInputElement>, row: Row) {
    const lines = event.clipboardData
      .getData("text")
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*[-•*▢]\s*/, "").trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    event.preventDefault();
    add(setIngredients, lines.map(ingredientRow), row.key);
    if (!row.quantity.trim() && !row.text.trim()) remove(setIngredients, row.key);
  }

  const move = (from: number, by: -1 | 1) =>
    setSteps((rows) => {
      const next = [...rows];
      [next[from], next[from + by]] = [next[from + by], next[from]];
      return next;
    });

  function submit() {
    setErrors({});
    setError(null);
    startTransition(async () => {
      const result = await callSave(() =>
        updateRecipe(
          item.id,
          {
            ...values,
            ingredients: ingredients.map((row) => joinIngredient(row.quantity, row.text)),
            instructions: steps.map((row) => row.text),
          },
          [
            ...unchangedFields(opened, values),
            ...unchangedFields(openedLists, { ingredients, instructions: steps }),
          ],
        ),
      );
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        setError(result.error);
        return;
      }
      toast({ title: "Recipe saved", tone: "success" });
      onClose();
    });
  }

  const text = (name: keyof typeof values, label: string, placeholder?: string) => (
    <Field label={label} error={errors[name]}>
      {(props) => (
        <Input
          {...props}
          value={values[name]}
          placeholder={placeholder}
          autoComplete="off"
          onChange={(event) => set(name)(event.target.value)}
        />
      )}
    </Field>
  );

  return (
    <DialogSurface open onClose={onClose} size="lg">
      <DialogPanel
        title="Edit recipe"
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
              {pending ? "Saving…" : "Save recipe"}
            </Button>
          </>
        }
      >
        <div className="grid gap-6">
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className="grid gap-4">
            {text("title", "Name")}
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
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {text("servings", "Servings", "4")}
              {text("prep_time", "Prep time", "15 min")}
              {text("cook_time", "Cook time", "30 min")}
              {text("total_time", "Total time", "45 min")}
              <div className="max-sm:col-span-2">{text("cuisine", "Cuisine", "Italian")}</div>
            </div>
          </div>

          <fieldset className="border-t border-line pt-5">
            <legend className="sr-only">Ingredients</legend>
            <p className="text-sm font-medium text-ink" aria-hidden>
              Ingredients
            </p>
            <p className="mt-0.5 text-[0.8125rem] text-ink-muted">
              Amounts that start with a number change with the servings.
            </p>
            {ingredients.length ? (
              <ul className="mt-3 grid gap-2">
                {ingredients.map((row, index) => (
                  <li key={row.key}>
                    <div className="flex items-center gap-1.5">
                      <Input
                        aria-label={`Amount of ingredient ${index + 1}`}
                        value={row.quantity}
                        placeholder="1 cup"
                        autoComplete="off"
                        autoFocus={row.key === added}
                        onPaste={(event) => pasteIngredients(event, row)}
                        onChange={(event) =>
                          change(setIngredients, row.key, { quantity: event.target.value })
                        }
                        className="w-22 shrink-0 sm:w-28"
                      />
                      <Input
                        aria-label={`Ingredient ${index + 1}`}
                        aria-invalid={errors[`ingredients.${index}`] ? true : undefined}
                        value={row.text}
                        placeholder="flour"
                        autoComplete="off"
                        enterKeyHint="next"
                        onPaste={(event) => pasteIngredients(event, row)}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                          // On to the next ingredient instead of saving halfway.
                          event.preventDefault();
                          if (row.text.trim()) add(setIngredients, undefined, row.key);
                        }}
                        onChange={(event) =>
                          change(setIngredients, row.key, { text: event.target.value })
                        }
                        className="min-w-0 flex-1"
                      />
                      <IconButton
                        label={`Remove ${row.text.trim() || `ingredient ${index + 1}`}`}
                        size="sm"
                        onClick={(event) => {
                          focusNextRow(event);
                          remove(setIngredients, row.key);
                        }}
                      >
                        <X aria-hidden />
                      </IconButton>
                    </div>
                    <RowError message={errors[`ingredients.${index}`]} />
                  </li>
                ))}
              </ul>
            ) : null}
            <RowError message={errors.ingredients} />
            <Button
              variant="ghost"
              size="sm"
              data-add
              className="mt-2 -ml-3"
              onClick={() => add(setIngredients)}
            >
              <Plus aria-hidden />
              Add ingredient
            </Button>
          </fieldset>

          <fieldset className="border-t border-line pt-5">
            <legend className="sr-only">Steps</legend>
            <p className="text-sm font-medium text-ink" aria-hidden>
              Steps
            </p>
            {steps.length ? (
              <ol className="mt-3 grid gap-2.5">
                {steps.map((row, index) => (
                  <li key={row.key}>
                    <div className="flex items-start gap-1.5">
                      <span
                        aria-hidden
                        className="w-5 shrink-0 pt-2.5 text-sm font-medium text-ink-subtle tabular-nums"
                      >
                        {index + 1}
                      </span>
                      <Textarea
                        aria-label={`Step ${index + 1}`}
                        aria-invalid={errors[`instructions.${index}`] ? true : undefined}
                        rows={2}
                        value={row.text}
                        autoFocus={row.key === added}
                        onChange={(event) =>
                          change(setSteps, row.key, { text: event.target.value })
                        }
                        className="min-w-0 flex-1"
                      />
                      <span className="flex shrink-0 pt-0.5">
                        <IconButton
                          label={`Move step ${index + 1} up`}
                          size="sm"
                          className="max-sm:hidden"
                          disabled={index === 0}
                          onClick={(event) => {
                            move(index, -1);
                            refocus(event);
                          }}
                        >
                          <ArrowUp aria-hidden />
                        </IconButton>
                        <IconButton
                          label={`Move step ${index + 1} down`}
                          size="sm"
                          className="max-sm:hidden"
                          disabled={index === steps.length - 1}
                          onClick={(event) => {
                            move(index, 1);
                            refocus(event);
                          }}
                        >
                          <ArrowDown aria-hidden />
                        </IconButton>
                        <DropdownMenu
                          label={`Step ${index + 1}`}
                          items={[
                            {
                              label: "Move up",
                              icon: ArrowUp,
                              disabled: index === 0,
                              onSelect: () => move(index, -1),
                            },
                            {
                              label: "Move down",
                              icon: ArrowDown,
                              disabled: index === steps.length - 1,
                              onSelect: () => move(index, 1),
                            },
                            {
                              label: "Remove step",
                              icon: Trash2,
                              tone: "danger",
                              onSelect: () => remove(setSteps, row.key),
                            },
                          ]}
                          renderTrigger={(props) => (
                            <IconButton
                              {...props}
                              label={`Options for step ${index + 1}`}
                              size="sm"
                            >
                              <Ellipsis aria-hidden />
                            </IconButton>
                          )}
                        />
                      </span>
                    </div>
                    <RowError message={errors[`instructions.${index}`]} className="pl-6.5" />
                  </li>
                ))}
              </ol>
            ) : null}
            <RowError message={errors.instructions} />
            <Button variant="ghost" size="sm" className="mt-2 -ml-3" onClick={() => add(setSteps)}>
              <Plus aria-hidden />
              Add step
            </Button>
          </fieldset>

          <div className="border-t border-line pt-5">
            <Field label="Private notes" hint="Only you can see these." error={errors.notes}>
              {(props) => (
                <Textarea
                  {...props}
                  rows={3}
                  value={values.notes}
                  placeholder="Tweaks, substitutions, how it turned out…"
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

function RowError({ message, className }: { message?: string; className?: string }) {
  return message ? (
    <p className={className}>
      <span className="text-xs text-danger">{message}</span>
    </p>
  ) : null;
}
