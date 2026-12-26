"use client";

import { Pencil, Plus, Sparkles, Tag, X } from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { useId, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { panelLabel } from "@/components/layout/panel";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { itemInsights } from "@/features/library/details";
import { TAG_NAME_MAX, normalizeTagName, splitTagNames } from "@/features/library/organize";
import { EVERYTHING_PATH } from "@/features/library/paths";
import {
  addTagsToItem,
  dismissTagSuggestions,
  removeTagFromItem,
} from "@/features/library/organize-actions";
import type { TagSummary } from "@/features/library/data";
import type { ItemTag, LibraryItem } from "@/features/library/types";
import { callSave } from "@/lib/call-action";
import { getJson } from "@/lib/own-api";
import { nameHas } from "@/lib/text-match";
import { cn } from "@/lib/utils";

const MAX_OPTIONS = 8;

const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;

/**
 * Tags on one save: applied tags (removable), a picker over the user's tags
 * that also creates new ones (comma-separate several), and the AI's suggested
 * tags, which can be added one by one, all at once, edited first or ignored.
 */
export function TagEditor({ item }: { item: LibraryItem }) {
  const toast = useToast();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [, startTransition] = useTransition();
  const [tags, setOptimisticTags] = useOptimistic(item.tags);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [options, setOptions] = useState<TagSummary[] | null>(null);
  const [dismissed, setDismissed] = useOptimistic(itemInsights(item).suggestedTagsDismissed);
  // A suggestion being edited in the input, and ones already used that way.
  const [editing, setEditing] = useState<string | null>(null);
  const [used, setUsed] = useState<string[]>([]);

  const insights = itemInsights(item);
  const suggestions = dismissed
    ? []
    : insights.suggestedTags.filter(
        (name) => !tags.some((tag) => same(tag.name, name)) && !used.includes(name),
      );

  const loadOptions = () => {
    if (options) return;
    void getJson<TagSummary[]>("/api/library/read/tags").then(setOptions, () => setOptions([]));
  };

  // What the last comma-separated part of the input matches.
  const query = normalizeTagName(text.split(",").at(-1) ?? "");
  const matches = useMemo(() => {
    const pool = (options ?? []).filter((option) => !tags.some((tag) => tag.id === option.id));
    const q = query.toLowerCase();
    return (q ? pool.filter((option) => nameHas(option.name, q)) : pool)
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        return aStarts - bStarts || b.count - a.count;
      })
      .slice(0, MAX_OPTIONS);
  }, [options, query, tags]);
  const canCreate =
    Boolean(query) &&
    !matches.some((option) => same(option.name, query)) &&
    !tags.some((tag) => same(tag.name, query));
  const entries = [
    ...matches.map((option) => ({ kind: "tag" as const, name: option.name, count: option.count })),
    ...(canCreate ? [{ kind: "create" as const, name: query, count: 0 }] : []),
  ];

  function add(names: string[]) {
    const fresh = names.filter((name) => !tags.some((tag) => same(tag.name, name)));
    if (!fresh.length) return;
    startTransition(async () => {
      setOptimisticTags((current) =>
        [...current, ...fresh.map((name) => ({ id: `pending:${name}`, name }))].sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
        ),
      );
      const result = await callSave(() => addTagsToItem(item.id, fresh));
      if (!result.ok) {
        toast({ title: "Couldn't add tags", description: result.error, tone: "error" });
        return;
      }
      setOptions(null);
    });
  }

  function remove(tag: ItemTag) {
    startTransition(async () => {
      setOptimisticTags((current) => current.filter((existing) => existing.id !== tag.id));
      const result = await callSave(() => removeTagFromItem(item.id, tag.id));
      if (!result.ok)
        toast({ title: "Couldn't remove tag", description: result.error, tone: "error" });
    });
  }

  function commit(extra?: string) {
    const names = splitTagNames(extra ? [...text.split(",").slice(0, -1), extra].join(",") : text);
    if (!names.length) return;
    add(names);
    if (editing) {
      setUsed((current) => [...current, editing]);
      setEditing(null);
    }
    setText("");
    setActive(0);
    // Close the list so it doesn't cover the suggestions; typing opens it again.
    setOpen(false);
  }

  function dismiss() {
    startTransition(async () => {
      setDismissed(true);
      const result = await callSave(() => dismissTagSuggestions(item.id));
      if (!result.ok)
        toast({ title: "That didn't work", description: result.error, tone: "error" });
    });
  }

  const showList = open && (entries.length > 0 || options === null);
  const activeEntry = entries[Math.min(active, entries.length - 1)];

  return (
    <section aria-label="Tags" className="grid gap-2">
      <h2 className={panelLabel}>Tags</h2>

      {tags.length ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Applied tags">
          {tags.map((tag) => {
            const pending = tag.id.startsWith("pending:");
            return (
              <li
                key={tag.id}
                className={cn(
                  "inline-flex h-8 max-w-full items-center gap-1 rounded-full border border-line-strong/80 pr-1.5 pl-3 text-[0.8125rem] text-ink pointer-coarse:h-9",
                  pending && "opacity-60",
                )}
              >
                {pending ? (
                  <span className="truncate">{tag.name}</span>
                ) : (
                  <Link
                    href={`${EVERYTHING_PATH}?tags=${tag.id}` as Route}
                    className="truncate hover:underline"
                    title={`Everything tagged ${tag.name}`}
                  >
                    {tag.name}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => remove(tag)}
                  disabled={pending}
                  aria-label={`Remove tag ${tag.name}`}
                  className="flex size-5 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-sunken hover:text-ink pointer-coarse:size-8"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="relative">
        <Tag
          className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-subtle"
          aria-hidden
        />
        <Input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="Add tags"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            showList && activeEntry ? `${listId}-${entries.indexOf(activeEntry)}` : undefined
          }
          placeholder={tags.length ? "Add another tag" : "Add tags, separated by commas"}
          maxLength={TAG_NAME_MAX * 5}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
            setOpen(true);
            loadOptions();
          }}
          onFocus={() => {
            setOpen(true);
            loadOptions();
          }}
          onBlur={() => setOpen(false)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setActive((index) => Math.min(index + 1, entries.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((index) => Math.max(index - 1, 0));
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (showList && activeEntry && !text.includes(",")) commit(activeEntry.name);
              else commit();
            } else if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            } else if (event.key === "Backspace" && !text && tags.length) {
              remove(tags[tags.length - 1]);
            }
          }}
          className="h-9 pl-8"
        />
        {showList ? (
          <ul
            id={listId}
            role="listbox"
            aria-label="Tag suggestions"
            className="absolute inset-x-0 top-full z-10 mt-1 max-h-60 overflow-y-auto rounded-[0.625rem] border border-line bg-surface-raised p-1 shadow-3"
          >
            {options === null ? (
              <li className="px-2.5 py-2 text-[0.8125rem] text-ink-muted">Loading your tags…</li>
            ) : (
              entries.map((entry, index) => (
                <li
                  key={`${entry.kind}:${entry.name}`}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={entry === activeEntry}
                  // Keep focus in the input so the list doesn't close first.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => commit(entry.name)}
                  onMouseEnter={() => setActive(index)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-sm",
                    entry === activeEntry ? "bg-surface-muted text-ink" : "text-ink-muted",
                  )}
                >
                  {entry.kind === "create" ? (
                    <>
                      <Plus className="size-3.5 shrink-0" aria-hidden />
                      <span className="truncate">
                        Create “<span className="text-ink">{entry.name}</span>”
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="truncate">{entry.name}</span>
                      <span className="ml-auto text-xs text-ink-subtle">{entry.count}</span>
                    </>
                  )}
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>

      {suggestions.length ? (
        <div className="grid gap-1.5">
          <div className="flex items-center gap-2">
            <p className="flex items-center gap-1.5 text-[0.8125rem] text-ink-muted">
              <Sparkles className="size-3.5 text-ink-subtle" aria-hidden />
              Suggested tags
            </p>
            <div className="ml-auto flex gap-1">
              <button
                type="button"
                onClick={() => add(suggestions)}
                className="rounded-full px-2 py-0.5 text-[0.8125rem] font-medium text-ink hover:bg-surface-muted"
              >
                Add all
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="rounded-full px-2 py-0.5 text-[0.8125rem] text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                Ignore
              </button>
            </div>
          </div>
          <ul className="flex flex-wrap gap-1.5" aria-label="Suggested tags">
            {suggestions.map((name) => (
              <li
                key={name}
                className="inline-flex h-7 items-center rounded-full border border-line-strong/80 pointer-coarse:h-9"
              >
                <button
                  type="button"
                  onClick={() => add([name])}
                  aria-label={`Add tag ${name}`}
                  className="inline-flex h-full items-center gap-1 rounded-l-full pr-1.5 pl-2 text-[0.8125rem] text-ink-muted hover:bg-surface-muted hover:text-ink"
                >
                  <Plus className="size-3" aria-hidden />
                  {name}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setText(name);
                    setEditing(name);
                    setOpen(true);
                    loadOptions();
                    inputRef.current?.focus();
                  }}
                  aria-label={`Edit ${name} before adding`}
                  className="flex h-full items-center rounded-r-full border-l border-line px-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
                >
                  <Pencil className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
