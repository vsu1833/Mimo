"use client";

import { Check, MoreHorizontal, Pencil, Plus, Tag, Trash2, X } from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { useOptimistic, useState, useTransition } from "react";
import { Button, IconButton, iconButtonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { DropdownMenu } from "@/components/ui/menu";
import { SearchField } from "@/components/ui/search-field";
import { useToast } from "@/components/ui/toast";
import type { TagSummary } from "@/features/library/data";
import { TAG_NAME_MAX, normalizeTagName } from "@/features/library/organize";
import { createTag, deleteTag, renameTag } from "@/features/library/organize-actions";
import { EVERYTHING_PATH } from "@/features/library/paths";
import { callAction } from "@/lib/call-action";
import { pluralize } from "@/lib/format";
import { nameHas } from "@/lib/text-match";
import { cn } from "@/lib/utils";
import { getLibrarySection } from "../sections";
import { MoreMenu } from "./library-menus";
import { ListHeader } from "./list-header";

type Change =
  | { kind: "add"; tag: TagSummary }
  | { kind: "rename"; id: string; name: string }
  | { kind: "remove"; id: string };

/** With more than this, they can be searched. */
const MANY = 12;

const byName = (a: TagSummary, b: TagSummary) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

/** All of the user's tags: search, create, rename, delete, and open a tag's saves. */
export function TagsManager({ tags: initial }: { tags: TagSummary[] }) {
  const section = getLibrarySection("tags");
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [tags, change] = useOptimistic(initial, (current: TagSummary[], action: Change) => {
    if (action.kind === "add") return [...current, action.tag].sort(byName);
    if (action.kind === "remove") return current.filter((tag) => tag.id !== action.id);
    return current
      .map((tag) => (tag.id === action.id ? { ...tag, name: action.name } : tag))
      .sort(byName);
  });
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<TagSummary | null>(null);

  const visible = tags.filter((tag) => nameHas(tag.name, q));

  function create() {
    const name = normalizeTagName(draft);
    if (!name) return;
    setDraft("");
    startTransition(async () => {
      change({ kind: "add", tag: { id: `pending:${name}`, name, count: 0 } });
      const result = await callAction(() => createTag(name));
      if (!result.ok) {
        setDraft(name);
        toast({ title: "Couldn't create the tag", description: result.error, tone: "error" });
      }
    });
  }

  function rename() {
    if (!renaming) return;
    const name = normalizeTagName(renaming.name);
    const current = tags.find((tag) => tag.id === renaming.id);
    setRenaming(null);
    if (!name || !current || name === current.name) return;
    startTransition(async () => {
      change({ kind: "rename", id: current.id, name });
      const result = await callAction(() => renameTag(current.id, name));
      if (!result.ok)
        toast({ title: "Couldn't rename it", description: result.error, tone: "error" });
    });
  }

  function remove(tag: TagSummary) {
    startTransition(async () => {
      change({ kind: "remove", id: tag.id });
      const result = await callAction(() => deleteTag(tag.id));
      toast(
        result.ok
          ? { title: `Deleted #${tag.name}`, description: "Nothing else was changed." }
          : { title: "Couldn't delete it", description: result.error, tone: "error" },
      );
    });
  }

  return (
    <>
      <ListHeader
        title={section.label}
        description={section.description}
        count={tags.length ? pluralize(tags.length, "tag") : null}
      >
        <form
          className="mr-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            create();
          }}
        >
          <label htmlFor="new-tag" className="sr-only">
            New tag
          </label>
          <Input
            id="new-tag"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={TAG_NAME_MAX}
            placeholder="New tag"
            className="h-9 w-36 sm:w-48"
          />
          <Button type="submit" variant="secondary" disabled={!normalizeTagName(draft)}>
            <Plus aria-hidden />
            Create
          </Button>
        </form>
        <MoreMenu />
      </ListHeader>

      {tags.length === 0 ? (
        <EmptyState
          icon={Tag}
          title="No tags yet"
          description="Create a tag above, or add tags to anything you have."
        />
      ) : (
        <>
          {tags.length > MANY ? (
            <SearchField
              aria-label="Find a tag"
              placeholder="Find a tag"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              onClear={() => setQ("")}
              className="mt-5 sm:max-w-xs"
            />
          ) : null}
          {visible.length ? (
            <ul className="mt-4 grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3" aria-label="Your tags">
              {visible.map((tag) => {
                const pending = tag.id.startsWith("pending:");
                const isRenaming = renaming?.id === tag.id;
                return (
                  <li
                    key={tag.id}
                    className={cn(
                      "flex min-h-12 items-center gap-2 border-b border-line py-1.5",
                      pending && "opacity-60",
                    )}
                  >
                    {isRenaming ? (
                      <form
                        className="flex flex-1 items-center gap-1"
                        onSubmit={(event) => {
                          event.preventDefault();
                          rename();
                        }}
                      >
                        <label htmlFor={`rename-${tag.id}`} className="sr-only">
                          Rename {tag.name}
                        </label>
                        <Input
                          id={`rename-${tag.id}`}
                          autoFocus
                          value={renaming.name}
                          maxLength={TAG_NAME_MAX}
                          onChange={(event) =>
                            setRenaming({ id: tag.id, name: event.target.value })
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Escape") setRenaming(null);
                          }}
                          className="h-8 min-w-0 flex-1"
                        />
                        <IconButton type="submit" label="Save name" size="sm">
                          <Check aria-hidden />
                        </IconButton>
                        <IconButton label="Cancel" size="sm" onClick={() => setRenaming(null)}>
                          <X aria-hidden />
                        </IconButton>
                      </form>
                    ) : (
                      <>
                        {pending ? (
                          <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                            #{tag.name}
                          </span>
                        ) : (
                          <Link
                            href={`${EVERYTHING_PATH}?tags=${tag.id}` as Route}
                            className="min-w-0 flex-1 truncate text-sm font-medium text-ink hover:underline"
                          >
                            #{tag.name}
                          </Link>
                        )}
                        <span className="text-[0.8125rem] text-ink-muted tabular-nums">
                          {pluralize(tag.count, "item")}
                        </span>
                        <DropdownMenu
                          label={`#${tag.name} options`}
                          items={[
                            {
                              label: "Rename",
                              icon: Pencil,
                              onSelect: () => setRenaming({ id: tag.id, name: tag.name }),
                            },
                            {
                              label: "Delete tag",
                              icon: Trash2,
                              tone: "danger",
                              onSelect: () => setDeleting(tag),
                            },
                          ]}
                          renderTrigger={(props) => (
                            <button
                              {...props}
                              type="button"
                              disabled={pending}
                              aria-label={`#${tag.name} options`}
                              className={iconButtonClasses({ size: "sm" })}
                            >
                              <MoreHorizontal aria-hidden />
                            </button>
                          )}
                        />
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-6 text-sm text-ink-muted">No tags match “{q.trim()}”.</p>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove(deleting)}
        title={deleting ? `Delete #${deleting.name}?` : "Delete tag?"}
        description={
          deleting
            ? `The tag comes off ${pluralize(deleting.count, "item")}. Nothing else about them changes.`
            : undefined
        }
        confirmLabel="Delete tag"
        tone="danger"
      />
    </>
  );
}
