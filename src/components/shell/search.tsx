"use client";

import { Compass, FolderClosed, Loader2, Plus, Search as SearchIcon } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { DialogPanel, DialogSurface } from "@/components/ui/dialog";
import { Photo } from "@/components/ui/photo";
import { SearchField } from "@/components/ui/search-field";
import { useCombobox } from "@/components/ui/use-combobox";
import { EXPLORE_PATH } from "@/features/auth/routes";
import { exploreHref } from "@/features/discovery/filters";
import { itemTypeMeta } from "@/features/library/item-types";
import { defaultListParams, listHref } from "@/features/library/query";
import { EVERYTHING_PATH } from "@/features/library/paths";
import { librarySections, type LibrarySectionId } from "@/features/library/sections";
import type { OwnSuggestion } from "@/features/save/types";
import { postJson } from "@/lib/own-api";
import { createSuggester, tidyQuery } from "@/lib/suggester";
import { bestMatches } from "@/lib/text-match";
import { useSuggestions } from "@/lib/use-suggester";
import { cn } from "@/lib/utils";
import { useOpenList } from "./list-search";
import { useSaveDialog } from "./save-dialog";
import { useAddress } from "./use-address";

const LIST_PAUSE_MS = 300;

/** What it looks through where there's no list on the page. */
const YOURS = "your saves and library";

/** Lists whose own name doesn't say what's looked through. */
const NAMES: Partial<Record<LibrarySectionId, string>> = {
  saved: "what you've saved",
  all: "everything you have",
  recent: "what's new",
};

/** What the search box looks through on this page, if the page is a list. */
function listName(pathname: string) {
  if (pathname === EXPLORE_PATH) return "posts, people and collections";
  if (/^\/library\/collections\/[^/]+$/.test(pathname)) return "this collection";
  const section = librarySections.find((s) => s.href === pathname && s.scope);
  return section ? (NAMES[section.id] ?? section.label.toLowerCase()) : null;
}

const createOwnSuggester = () =>
  createSuggester<OwnSuggestion>({
    keyOf: ({ key }) => key,
    narrow: (query, items) =>
      bestMatches(query, items, ({ title, meta }) => ({ title, other: meta })),
    delayMs: 200,
    slowMs: 4000,
    load: async (query, signal) =>
      (await postJson<{ items: OwnSuggestion[] }>("/api/library/search", { query }, signal)).items,
  });

/**
 * Everything the search box can do with some text: open one of the person's
 * own saves, list all that match, or go and find something new by that name.
 */
function useOwnSearch(text: string, active: boolean, done: () => void) {
  const [suggester] = useState(createOwnSuggester);
  const state = useSuggestions(suggester);
  const router = useRouter();
  const openSave = useSaveDialog();
  const query = tidyQuery(text);
  useEffect(() => suggester.type(active ? text : ""), [suggester, text, active]);

  const seeAll = () => {
    done();
    router.push(listHref(EVERYTHING_PATH, { ...defaultListParams, q: query }));
  };
  return {
    state,
    query,
    /** The suggestions, then the three rows under them. */
    count: state.items.length + 3,
    choose: (index: number) => {
      const item = state.items[index];
      const after = index - state.items.length;
      if (item) {
        done();
        router.push(item.href as Route);
      } else if (after === 0) {
        seeAll();
      } else if (after === 1) {
        done();
        openSave({ find: "all", query });
      } else {
        done();
        router.push(exploreHref(EXPLORE_PATH, { query, view: "all" }) as Route);
      }
    },
    seeAll,
  };
}

type OwnSearch = ReturnType<typeof useOwnSearch>;
type Combobox = ReturnType<typeof useCombobox>;

function SuggestionList({ search, combobox }: { search: OwnSearch; combobox: Combobox }) {
  const { state, query } = search;
  const { items } = state;
  const row = (at: number) =>
    cn(
      "flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-2 py-1.5",
      at === combobox.active && "bg-surface-muted",
    );
  return (
    <>
      <ul {...combobox.listProps} aria-label="Suggestions" aria-busy={state.status === "loading"}>
        {items.map((item, index) => (
          <li key={item.key} {...combobox.optionProps(index)} className={row(index)}>
            <SuggestionImage item={item} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">{item.title}</span>
              <span className="block truncate text-[0.8125rem] text-ink-muted">{item.meta}</span>
            </span>
          </li>
        ))}
        {items.length ? <li role="presentation" className="-mx-1.5 my-1.5 h-px bg-line" /> : null}
        <li {...combobox.optionProps(items.length)} className={row(items.length)}>
          <span className="flex size-10 shrink-0 items-center justify-center text-ink-muted">
            <SearchIcon className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm text-ink">
            {state.status === "ready" && !items.length
              ? `No quick match for “${query}”. Search everything`
              : `See everything matching “${query}”`}
          </span>
        </li>
        <li {...combobox.optionProps(items.length + 1)} className={row(items.length + 1)}>
          <span className="flex size-10 shrink-0 items-center justify-center text-ink-muted">
            <Plus className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm text-ink">
            Find “{query}” to add: movies, books, places…
          </span>
        </li>
        <li {...combobox.optionProps(items.length + 2)} className={row(items.length + 2)}>
          <span className="flex size-10 shrink-0 items-center justify-center text-ink-muted">
            <Compass className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm text-ink">
            Look for “{query}” in Explore
          </span>
        </li>
      </ul>
      <p role="status" className={state.status === "failed" ? "px-2 py-1.5 text-sm" : "sr-only"}>
        {state.status === "failed"
          ? "Suggestions didn't load. Press Enter to search."
          : state.status === "loading"
            ? "Searching"
            : `${items.length} suggested`}
      </p>
    </>
  );
}

function SuggestionImage({ item }: { item: OwnSuggestion }) {
  const Icon = item.type === "collection" ? FolderClosed : itemTypeMeta[item.type].icon;
  return (
    <span className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-muted text-ink-subtle">
      <Photo
        src={item.image}
        fill
        sizes="2.5rem"
        className="object-cover"
        instead={<Icon className="size-4" strokeWidth={1.75} aria-hidden />}
      />
    </span>
  );
}

/**
 * The search box at the top. On a list in the library it searches that list as
 * you type; anywhere else it suggests from everything someone has.
 */
export function SearchBox({ className }: { className?: string }) {
  return (
    // What it searches depends on the page, whose address may not be known yet.
    <Suspense
      fallback={
        <SearchField
          type="text"
          readOnly
          tabIndex={-1}
          placeholder={`Search ${YOURS}`}
          aria-label={`Search ${YOURS}`}
          shortcut="/"
          className={className}
          inputClassName="border-line bg-surface"
        />
      }
    >
      <CurrentSearchBox className={className} />
    </Suspense>
  );
}

function CurrentSearchBox({ className }: { className?: string }) {
  const pathname = useAddress();
  const list = useOpenList();
  const name = listName(pathname);
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<{ on: string; text: string } | null>(null);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);

  // What's typed belongs to the page it was typed on; a list says what it's
  // searched for once the two agree.
  const mine = typed?.on === pathname ? typed.text : null;
  const text = mine ?? (name ? (list?.query ?? "") : "");
  const change = (next: string | null) => {
    setDismissed(null);
    setTyped(next === null ? null : { on: pathname, text: next });
  };

  const [seen, setSeen] = useState(list?.query);
  if (seen !== list?.query) {
    setSeen(list?.query);
    // Its search was cleared or changed from the page itself, or has caught up.
    if (list && ((list.query === "" && seen) || list.query.trim() === mine?.trim())) setTyped(null);
  }
  useEffect(() => {
    if (!list || mine === null || mine.trim() === list.query.trim()) return;
    const timer = setTimeout(() => list.apply(mine), LIST_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [list, mine]);

  // "/" goes to search from anywhere (unless something is being typed).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        event.key !== "/" ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        target.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
        document.querySelector("dialog[open]")
      ) {
        return;
      }
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const suggesting = !name && focused && tidyQuery(text).length >= 2 && dismissed !== text;
  const search = useOwnSearch(text, suggesting, () => {
    setTyped(null);
    input.current?.blur();
  });
  const combobox = useCombobox({
    count: suggesting ? search.count : 0,
    open: suggesting,
    resetKey: search.query,
    onChoose: search.choose,
    onSubmit: () => {
      if (name || !search.query) return;
      search.seeAll();
    },
    onDismiss: () => setDismissed(text),
  });

  return (
    <div role="search" aria-label={name ?? YOURS} className={cn("relative", className)}>
      <SearchField
        ref={input}
        type="text"
        value={text}
        onChange={(event) => change(event.target.value)}
        onClear={() => {
          change("");
          input.current?.focus();
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        busy={
          suggesting && search.state.status === "loading" ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : null
        }
        placeholder={`Search ${name ?? YOURS}`}
        aria-label={`Search ${name ?? YOURS}`}
        shortcut="/"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={200}
        inputClassName="border-line bg-surface"
        {...(name ? {} : combobox.inputProps)}
      />
      {suggesting ? (
        <div className="absolute inset-x-0 top-full z-50 mt-1.5 max-h-[min(34rem,calc(100dvh-6rem))] min-w-72 animate-fade-in overflow-y-auto rounded-card border border-line bg-surface-raised p-1.5 shadow-3">
          <SuggestionList search={search} combobox={combobox} />
        </div>
      ) : null}
    </div>
  );
}

/** Search on a phone: the whole screen, with the keyboard up. */
export function SearchSheet({ onClose }: { onClose: () => void }) {
  const pathname = useAddress();
  const list = useOpenList();
  const name = listName(pathname);
  const [text, setText] = useState(list?.query ?? "");
  const [dismissed, setDismissed] = useState<string | null>(null);
  const search = useOwnSearch(text, true, onClose);
  const enough = search.query.length >= 2;
  const open = enough && dismissed !== text;
  const combobox = useCombobox({
    count: open ? search.count : 0,
    open,
    resetKey: search.query,
    onChoose: search.choose,
    onSubmit: () => {
      if (!search.query) return;
      if (name && list) inList();
      else search.seeAll();
    },
    onDismiss: () => setDismissed(text),
  });
  const inList = () => {
    list?.apply(search.query);
    onClose();
  };

  return (
    <DialogSurface open onClose={onClose} className="h-[100dvh] max-h-none rounded-none">
      <DialogPanel title="Search">
        <SearchField
          type="text"
          value={text}
          onChange={(event) => {
            setDismissed(null);
            setText(event.target.value);
          }}
          onClear={() => setText("")}
          busy={
            search.state.status === "loading" ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : null
          }
          size="lg"
          placeholder={`Search ${YOURS}`}
          aria-label={`Search ${YOURS}`}
          spellCheck={false}
          enterKeyHint="search"
          maxLength={200}
          data-autofocus
          {...combobox.inputProps}
        />
        <div className="-mx-2 mt-3">
          {name && list && search.query && pathname !== EVERYTHING_PATH ? (
            <button
              type="button"
              onClick={inList}
              className="flex min-h-11 w-full items-center gap-3 rounded-control px-2 text-left text-sm font-medium text-ink"
            >
              <span className="flex size-10 shrink-0 items-center justify-center text-ink-muted">
                <SearchIcon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 truncate">
                {pathname === EXPLORE_PATH ? "In Explore" : `Only in ${name}`}: “{search.query}”
              </span>
            </button>
          ) : null}
          {open ? (
            <SuggestionList search={search} combobox={combobox} />
          ) : (
            <p className="px-2 py-3 text-sm text-ink-muted">
              Find anything you have by its name, a word in it, or a tag.
            </p>
          )}
        </div>
      </DialogPanel>
    </DialogSurface>
  );
}
