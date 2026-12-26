"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { DropdownMenu, type MenuEntry } from "@/components/ui/menu";
import type { TagSummary } from "@/features/library/data";
import { ITEM_STATUSES, ITEM_TYPES, itemTypeMeta } from "@/features/library/item-types";
import { finalRules, statusLabelsFor, type SmartRules } from "@/features/library/organize";
import { countSmartMatches } from "@/features/library/organize-actions";
import { SOURCE_PLATFORMS, sourcePlatformLabels } from "@/features/library/platforms";
import { SAVED_WITHIN, savedWithinLabels } from "@/features/library/query";
import { callAction } from "@/lib/call-action";
import { pluralize } from "@/lib/format";
import { getJson } from "@/lib/own-api";

/** One condition per field; the order they were added is the order shown. */
export type RuleField =
  "types" | "tags" | "platforms" | "favorite" | "saved" | "statuses" | "genre";

const fieldLabels: Record<RuleField, string> = {
  types: "Type",
  tags: "Tags",
  platforms: "Source",
  favorite: "Favorite",
  saved: "Date saved",
  statuses: "Progress",
  genre: "Genre",
};

/** Fields a set of rules uses, in display order. */
export function fieldsOf(rules: SmartRules): RuleField[] {
  const fields: RuleField[] = [];
  if (rules.types) fields.push("types");
  if (rules.tags) fields.push("tags");
  if (rules.platforms) fields.push("platforms");
  if (rules.favorite !== undefined) fields.push("favorite");
  if (rules.savedWithinDays || rules.savedAfter || rules.savedBefore) fields.push("saved");
  if (rules.statuses) fields.push("statuses");
  if (rules.genre !== undefined) fields.push("genre");
  return fields;
}

function toggled<T>(list: T[] | undefined, value: T) {
  const current = list ?? [];
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  return next;
}

/**
 * Simple rule builder for smart collections: a list of conditions (each
 * field at most once), all of which must match. Shows how many saves match.
 */
export function SmartRulesEditor({
  rules,
  onChange,
}: {
  rules: SmartRules;
  onChange: (rules: SmartRules) => void;
}) {
  const [fields, setFields] = useState<RuleField[]>(() => fieldsOf(rules));
  const [tags, setTags] = useState<TagSummary[] | null>(null);
  const [count, setCount] = useState<{ key: string; value: number | null } | null>(null);
  const [datesMode, setDatesMode] = useState(Boolean(rules.savedAfter || rules.savedBefore));

  const usesTags = fields.includes("tags");
  useEffect(() => {
    if (!usesTags || tags) return;
    let live = true;
    void getJson<TagSummary[]>("/api/library/read/tags").then(
      (found) => live && setTags(found),
      () => live && setTags([]),
    );
    return () => {
      live = false;
    };
  }, [usesTags, tags]);

  // Live count of matching saves, debounced.
  const final = finalRules(rules);
  const key = final.ok ? JSON.stringify(final.rules) : "";
  useEffect(() => {
    if (!key) return;
    let live = true;
    const timer = setTimeout(() => {
      void callAction(() => countSmartMatches(JSON.parse(key))).then((result) => {
        if (live) setCount({ key, value: result.ok ? result.count : null });
      });
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key]);

  const set = (patch: Partial<SmartRules>) => {
    const next: SmartRules = { ...rules, ...patch };
    for (const [name, value] of Object.entries(next)) {
      if (value === undefined) delete next[name as keyof SmartRules];
    }
    onChange(next);
  };

  function addField(field: RuleField) {
    setFields((current) => [...current, field]);
    if (field === "favorite") set({ favorite: true });
    if (field === "saved") set({ savedWithinDays: 30 });
  }

  function removeField(field: RuleField) {
    setFields((current) => current.filter((f) => f !== field));
    if (field === "saved") {
      set({ savedWithinDays: undefined, savedAfter: undefined, savedBefore: undefined });
      setDatesMode(false);
    } else set({ [field]: undefined });
  }

  const remaining = (Object.keys(fieldLabels) as RuleField[]).filter((f) => !fields.includes(f));
  const addMenu: MenuEntry[] = remaining.map((field) => ({
    label: fieldLabels[field],
    onSelect: () => addField(field),
  }));

  const arr = <T,>(list: T[] | undefined) => (list && list.length ? list : undefined);

  return (
    <div className="grid gap-3">
      {fields.length ? (
        <ul className="divide-y divide-line border-y border-line" aria-label="Conditions">
          {fields.map((field, index) => (
            <li key={field} className="pt-1.5 pb-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-ink">
                  {index > 0 ? <span className="text-ink-muted">and </span> : null}
                  {index > 0 ? fieldLabels[field].toLowerCase() : fieldLabels[field]}
                </p>
                <IconButton
                  label={`Remove the ${fieldLabels[field].toLowerCase()} condition`}
                  size="sm"
                  className="-mr-2"
                  onClick={() => removeField(field)}
                >
                  <X aria-hidden />
                </IconButton>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {field === "types"
                  ? ITEM_TYPES.map((type) => (
                      <Chip
                        key={type}
                        active={Boolean(rules.types?.includes(type))}
                        onClick={() => set({ types: arr(toggled(rules.types, type)) })}
                      >
                        {itemTypeMeta[type].plural}
                      </Chip>
                    ))
                  : null}

                {field === "platforms"
                  ? SOURCE_PLATFORMS.map((platform) => (
                      <Chip
                        key={platform}
                        active={Boolean(rules.platforms?.includes(platform))}
                        onClick={() => set({ platforms: arr(toggled(rules.platforms, platform)) })}
                      >
                        {sourcePlatformLabels[platform]}
                      </Chip>
                    ))
                  : null}

                {field === "statuses"
                  ? ITEM_STATUSES.map((status) => (
                      <Chip
                        key={status}
                        active={Boolean(rules.statuses?.includes(status))}
                        onClick={() => set({ statuses: arr(toggled(rules.statuses, status)) })}
                      >
                        {statusLabelsFor(rules.types)[status]}
                      </Chip>
                    ))
                  : null}

                {field === "genre" ? (
                  <Input
                    value={rules.genre ?? ""}
                    maxLength={60}
                    aria-label="Genre contains"
                    placeholder="Drama, sci-fi, fantasy…"
                    onChange={(event) => set({ genre: event.target.value })}
                    className="max-w-xs"
                  />
                ) : null}

                {field === "favorite" ? (
                  <>
                    <Chip active={rules.favorite === true} onClick={() => set({ favorite: true })}>
                      Favorites
                    </Chip>
                    <Chip
                      active={rules.favorite === false}
                      onClick={() => set({ favorite: false })}
                    >
                      Not favorites
                    </Chip>
                  </>
                ) : null}

                {field === "tags" ? (
                  tags === null ? (
                    <span className="text-[0.8125rem] text-ink-muted">Loading your tags…</span>
                  ) : tags.length ? (
                    <>
                      {tags.map((tag) => (
                        <Chip
                          key={tag.id}
                          active={Boolean(rules.tags?.includes(tag.id))}
                          onClick={() => set({ tags: arr(toggled(rules.tags, tag.id)) })}
                        >
                          {tag.name}
                        </Chip>
                      ))}
                      {(rules.tags ?? [])
                        .filter((id) => !tags.some((tag) => tag.id === id))
                        .map((id) => (
                          <Chip
                            key={id}
                            active
                            onClick={() => set({ tags: arr(toggled(rules.tags, id)) })}
                          >
                            Deleted tag
                          </Chip>
                        ))}
                    </>
                  ) : (
                    <span className="text-[0.8125rem] text-ink-muted">
                      You haven&apos;t made any tags yet. Add tags from a save&apos;s details.
                    </span>
                  )
                ) : null}

                {field === "saved" ? (
                  <div className="grid w-full gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {SAVED_WITHIN.map((days) => (
                        <Chip
                          key={days}
                          active={!datesMode && rules.savedWithinDays === days}
                          onClick={() => {
                            setDatesMode(false);
                            set({
                              savedWithinDays: days,
                              savedAfter: undefined,
                              savedBefore: undefined,
                            });
                          }}
                        >
                          {savedWithinLabels[days]}
                        </Chip>
                      ))}
                      <Chip
                        active={datesMode}
                        onClick={() => {
                          setDatesMode(true);
                          set({ savedWithinDays: undefined });
                        }}
                      >
                        Between dates
                      </Chip>
                    </div>
                    {datesMode ? (
                      <div className="grid grid-cols-2 gap-3 text-[0.8125rem] text-ink-muted">
                        <label className="grid min-w-0 gap-1">
                          From
                          <Input
                            type="date"
                            value={rules.savedAfter ?? ""}
                            onChange={(event) =>
                              set({ savedAfter: event.target.value || undefined })
                            }
                            className="min-w-0"
                          />
                        </label>
                        <label className="grid min-w-0 gap-1">
                          To
                          <Input
                            type="date"
                            value={rules.savedBefore ?? ""}
                            onChange={(event) =>
                              set({ savedBefore: event.target.value || undefined })
                            }
                            className="min-w-0"
                          />
                        </label>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">
          Choose what belongs here, like a type, a tag or where it came from. Whatever matches all
          of it appears by itself.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {remaining.length ? (
          <DropdownMenu
            label="Add a condition"
            align="start"
            items={addMenu}
            renderTrigger={(props) => (
              <Button {...props} variant="secondary" size="sm">
                <Plus aria-hidden />
                Add a condition
              </Button>
            )}
          />
        ) : null}
        <p className="ml-auto text-[0.8125rem] text-ink-muted" aria-live="polite">
          {!final.ok
            ? fields.length
              ? final.error
              : null
            : count?.key === key && count.value !== null
              ? `${pluralize(count.value, "item")} right now`
              : "Counting…"}
        </p>
      </div>
    </div>
  );
}
