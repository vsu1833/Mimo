"use client";

import { ArrowRight, Link2, Loader2, MapPinned, PencilLine } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent, type RefObject } from "react";
import { preconnect } from "react-dom";
import { textLinkClasses } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { ScrollRow } from "@/components/ui/scroll-row";
import { SearchField } from "@/components/ui/search-field";
import { useCombobox } from "@/components/ui/use-combobox";
import { searchClosely, type ClosePlaces } from "@/features/places/search/browser";
import { samePlace } from "@/features/places/search/query";
import type { SearchArea } from "@/features/places/search/types";
import { createSuggester, tidyQuery, type SuggestProblem } from "@/lib/suggester";
import { bestMatches, typedMatch } from "@/lib/text-match";
import { useSuggestions } from "@/lib/use-suggester";
import { cn } from "@/lib/utils";
import { linkIn } from "../handed-over";
import { ADD_KINDS, FIND_KINDS, FIND_TYPES, hostsOf, sourcesOf } from "../kinds";
import { readFound } from "../read-found";
import { asSuggestions, suggestAll, suggestOne, suggestSpots } from "../suggest";
import type { AddType, FindType, Suggestion } from "../types";
import { Thumb } from "./thumb";
import { ToReview } from "./to-review";

type Scope = FindType | "all";

const QUERY_MAX = 120;
/** Shorter than this could be the start of anything. */
const minLength = (scope: Scope) => (scope === "all" ? 3 : 2);

const narrow = (query: string, items: Suggestion[]) =>
  bestMatches(query, items, (item) => ({ title: item.title, other: item.subtitle }));

const keyOf = (item: Suggestion) => item.key;

/** One per type, each remembering what it has found. */
const createSuggesters = () =>
  Object.fromEntries(
    (["all", ...FIND_TYPES] as const).map((scope) => [
      scope,
      createSuggester<Suggestion>({
        keyOf,
        narrow,
        minLength: minLength(scope),
        delayMs: scope === "all" ? 300 : 250,
        load: (query, signal, show) =>
          scope === "all"
            ? suggestAll(query, signal, show, (type) => FIND_KINDS[type].plural.toLowerCase())
            : scope === "place"
              ? suggestSpots(query, signal, show)
              : suggestOne(scope, query, signal),
      }),
    ]),
  ) as Record<Scope, ReturnType<typeof createSuggester<Suggestion>>>;

const PROBLEMS: Record<SuggestProblem, string> = {
  offline: "You're offline. This carries on when you're back.",
  busy: "The search service is busy right now. Give it a moment.",
  failed: "Search didn't answer.",
};

type Close = { query: string; searching: boolean } & ClosePlaces;

/** Every word typed is in its name, or all of them are in its name and address. */
const fits = (query: string, item: Suggestion) =>
  typedMatch(query, item.title, item.subtitle ?? "") >= 2;

/** What looking closely found, then the quick answers that add something to it. */
function withCloser(query: string, closer: Suggestion[], quick: Suggestion[]) {
  const sure = closer.some((item) => fits(query, item));
  return [
    ...closer,
    ...quick.filter(
      (item) =>
        item.type === "place" &&
        (!sure || fits(query, item)) &&
        !closer.some((other) => other.type === "place" && samePlace(other.found, item.found)),
    ),
  ];
}

/** Staying on a suggestion for this long mostly means it will be chosen. */
const REST_MS = 120;

/** A tap this soon after the list moved was aimed at what was there before. */
const AIMED_MS = 300;

/** Keeps such a tap from choosing what has just moved under the finger. */
function useSteadyTaps(keys: string) {
  const last = useRef({ keys, movedAt: -AIMED_MS });
  useEffect(() => {
    const { keys: before, movedAt } = last.current;
    const moved = Boolean(before) && !keys.startsWith(before);
    last.current = { keys, movedAt: moved ? performance.now() : movedAt };
  }, [keys]);
  return (event: MouseEvent) => {
    if (performance.now() - last.current.movedAt < AIMED_MS) event.stopPropagation();
  };
}

const areaLine = (area: SearchArea) => [area.name, area.region].filter(Boolean).join(", ");

/**
 * One box for everything that can be found by name, or saved from a link.
 * Suggestions come while typing, straight from free public services; they are
 * sent the words typed and nothing else.
 */
export function Finder({
  reviewing = false,
  scope,
  query,
  inputRef,
  onScope,
  onQuery,
  onChoose,
  onLink,
  onOwn,
  onAdd,
  onByHand,
}: {
  /** They're looking for what they want to review, rather than for something to keep. */
  reviewing?: boolean;
  scope: Scope;
  query: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onScope: (scope: Scope) => void;
  onQuery: (query: string) => void;
  onChoose: (item: Suggestion) => void;
  onLink: (url: string) => void;
  /** Something that's in their library already. */
  onOwn: (href: string) => void;
  onAdd: (type: AddType) => void;
  /** It can't be found: add it by its name. */
  onByHand: (type: FindType, name: string) => void;
}) {
  const [suggesters] = useState(createSuggesters);
  const suggester = suggesters[scope];
  const state = useSuggestions(suggester);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [close, setClose] = useState<Close | null>(null);
  const looking = useRef<AbortController | null>(null);

  const text = tidyQuery(query);
  const link = linkIn(query);
  useEffect(() => suggester.type(link ? "" : query), [suggester, query, link]);
  const typing = Boolean(text) && !link;
  useEffect(() => {
    // Connecting takes about as long as asking, so it starts with the first letter.
    if (typing) for (const host of hostsOf(scope)) preconnect(host, { crossOrigin: "anonymous" });
  }, [typing, scope]);
  useEffect(() => () => looking.current?.abort(), []);

  const closely = close && scope === "place" && close.query === text ? close : null;
  const items = closely
    ? withCloser(text, asSuggestions(closely.places), state.items)
    : state.items;
  const waiting = Boolean(closely?.searching) || state.status === "loading";
  const enough = text.length >= minLength(scope);
  const open = Boolean(link || (enough && dismissed !== text));
  const shown = open && !link ? items : [];

  async function lookClosely(area: SearchArea | null = null) {
    looking.current?.abort();
    const mine = new AbortController();
    looking.current = mine;
    const show = (searching: boolean, found: ClosePlaces) => {
      if (!mine.signal.aborted) setClose({ query: text, searching, ...found });
    };
    show(true, { places: [], area, otherAreas: [], failures: 0 });
    const found = await searchClosely(text, area, mine.signal, (sofar) => show(true, sofar));
    show(false, found);
  }

  // Nothing quick has every word that was typed, like the town: once typing
  // stops, look more closely without being asked.
  const unsure =
    scope === "place" &&
    text.length >= 5 &&
    state.status === "ready" &&
    !state.items.some((item) => fits(text, item));
  const look = useRef(lookClosely);
  useEffect(() => {
    look.current = lookClosely;
  });
  useEffect(() => {
    if (!unsure || state.query !== text) return;
    const timer = setTimeout(() => void look.current(), 900);
    return () => clearTimeout(timer);
  }, [unsure, state.query, text]);

  const combobox = useCombobox({
    count: link ? 1 : shown.length,
    open,
    resetKey: `${scope}:${text}`,
    onChoose: (index) => {
      if (link) onLink(link);
      else if (shown[index]) onChoose(shown[index]);
    },
    onDismiss: () => setDismissed(text),
  });
  const picking = combobox.active >= 0;
  useEffect(() => {
    suggester.hold(picking);
    return () => suggester.hold(false);
  }, [suggester, picking]);
  const reached = shown[combobox.active];
  useEffect(() => {
    if (!reached || reached.type === "place") return;
    // Its details are there by the time it's chosen, or nearly.
    const timer = setTimeout(() => void readFound(reached).catch(() => {}), REST_MS);
    return () => clearTimeout(timer);
  }, [reached]);
  const onTap = useSteadyTaps(shown.map(keyOf).join(" "));

  const nothing =
    open && !link && !shown.length && (closely ? !closely.searching : state.status === "ready");
  const failed = !closely && state.status === "failed";

  return (
    <div className="grid gap-4">
      <SearchField
        ref={inputRef}
        // In a "search" field, browsers let Escape empty the box instead of closing the dialog.
        type="text"
        size="lg"
        value={query}
        onChange={(event) => {
          setDismissed(null);
          onQuery(event.target.value);
        }}
        onPaste={(event) => {
          const pasted = linkIn(event.clipboardData.getData("text"));
          if (!pasted || query.trim()) return;
          event.preventDefault();
          onLink(pasted);
        }}
        onClear={() => {
          onQuery("");
          inputRef.current?.focus();
        }}
        busy={open && waiting ? <Loader2 className="animate-spin" aria-hidden /> : null}
        placeholder={
          scope !== "all"
            ? `Try “${FIND_KINDS[scope].example}”${FIND_KINDS[scope].orElse ?? ""}`
            : reviewing
              ? "Search by name"
              : "Search by name, or paste a link"
        }
        aria-label={
          scope === "all"
            ? "Search by name, or paste a link"
            : `Name of the ${FIND_KINDS[scope].noun}`
        }
        maxLength={2048}
        spellCheck={false}
        enterKeyHint="search"
        data-autofocus
        {...combobox.inputProps}
      />

      <ScrollRow
        role="group"
        aria-label="What to search for"
        className="-mx-5 gap-1.5 px-5 sm:-mx-6 sm:px-6"
      >
        {(["all", ...FIND_TYPES] as const).map((one) => (
          <Chip
            key={one}
            active={one === scope}
            onClick={() => {
              onScope(one);
              inputRef.current?.focus();
            }}
          >
            {one === "all" ? "Everything" : FIND_KINDS[one].plural}
          </Chip>
        ))}
      </ScrollRow>

      {/* A steady height, so the dialog doesn't jump as answers come in. */}
      <div className="min-h-[min(21rem,42dvh)]">
        {!text ? (
          reviewing ? (
            <ToReview scope={scope} onOwn={onOwn} />
          ) : (
            <AddYourOwn onAdd={onAdd} />
          )
        ) : link ? (
          <ul {...combobox.listProps} aria-label="Link">
            <li {...combobox.optionProps(0)} className={rowClasses(true)}>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-surface-raised text-ink-muted">
                <Link2 className="size-4.5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">
                  {reviewing ? "Save this link first, then share it" : "Save this link"}
                </span>
                <span className="block truncate text-[0.8125rem] text-ink-muted">{link}</span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />
            </li>
          </ul>
        ) : !enough ? (
          <p className="py-2 text-sm text-ink-muted">
            {scope === "all" ? "Keep typing, or choose a type above." : "Keep typing…"}
          </p>
        ) : !open ? (
          <p className="py-2 text-sm text-ink-muted">
            <button type="button" className={textLinkClasses} onClick={() => setDismissed(null)}>
              Show what was found
            </button>
          </p>
        ) : (
          <>
            {shown.length ? (
              <ul
                {...combobox.listProps}
                aria-label="Suggestions"
                aria-busy={waiting}
                onClickCapture={onTap}
                className="-mx-2"
              >
                {shown.map((item, index) => (
                  <li
                    key={item.key}
                    {...combobox.optionProps(index)}
                    className={rowClasses(index === combobox.active)}
                  >
                    <Thumb
                      url={item.imageUrl}
                      type={item.type}
                      className={
                        item.type === "place"
                          ? "size-10"
                          : item.type === "recipe"
                            ? "h-10 w-14"
                            : "h-14 w-10"
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm font-medium break-words text-ink">
                        {item.title}
                      </span>
                      {item.subtitle ? (
                        <span className="line-clamp-1 text-[0.8125rem] break-words text-ink-muted">
                          {item.subtitle}
                        </span>
                      ) : null}
                    </span>
                    {scope === "all" ? (
                      <span className="shrink-0 text-xs text-ink-subtle first-letter:uppercase">
                        {FIND_KINDS[item.type].noun}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : waiting ? (
              <ListSkeleton />
            ) : null}

            <div role="status" className="text-sm text-ink-muted">
              {failed ? (
                <p className="py-2">
                  {PROBLEMS[state.problem ?? "failed"]}{" "}
                  {state.problem === "offline" ? null : (
                    <button
                      type="button"
                      className={textLinkClasses}
                      onClick={() => suggester.retry()}
                    >
                      Try again
                    </button>
                  )}
                </p>
              ) : nothing ? (
                <p className="py-2">
                  {closely
                    ? closely.failures === 2
                      ? "Place search didn't answer. Try again in a moment."
                      : closely.area
                        ? `Nothing by that name around ${areaLine(closely.area)}.`
                        : "Nothing by that name. Adding the town helps, like “Eater's Den, Vasco da Gama”."
                    : `Nothing found for “${text}”. Check the spelling, or try fewer words.`}
                </p>
              ) : closely?.searching ? (
                <p className="py-2">Looking more closely. This takes a few seconds…</p>
              ) : state.note ? (
                <p className="py-2">{state.note}</p>
              ) : waiting && state.slow ? (
                <p className="py-2">Still looking. The search service is slow right now…</p>
              ) : (
                <span className="sr-only">
                  {waiting ? "Searching" : `${shown.length} suggestions`}
                </span>
              )}
            </div>

            {closely && !closely.searching && closely.otherAreas.length ? (
              <div className="flex flex-wrap items-center gap-1.5 py-2 text-sm text-ink-muted">
                <span className="mr-1">In another town?</span>
                {closely.otherAreas.map((area) => (
                  <Chip key={`${area.lat},${area.lng}`} onClick={() => void lookClosely(area)}>
                    {areaLine(area)}
                  </Chip>
                ))}
              </div>
            ) : null}

            {waiting && !shown.length ? null : (
              <div className="mt-1 grid gap-0.5 border-t border-line pt-2">
                {scope === "place" && !closely ? (
                  <FootButton icon={MapPinned} onClick={() => void lookClosely()}>
                    Search more places for “{text}”
                  </FootButton>
                ) : null}
                {scope === "all" ? (
                  <div className="flex flex-wrap items-center gap-x-1 gap-y-1.5 py-1.5 text-sm text-ink-muted">
                    <span className="mr-1">Not here? Add it yourself as a</span>
                    {FIND_TYPES.map((type) => (
                      <button
                        key={type}
                        type="button"
                        className={cn(textLinkClasses, "px-1")}
                        onClick={() => onByHand(type, text.slice(0, QUERY_MAX))}
                      >
                        {FIND_KINDS[type].noun}
                      </button>
                    ))}
                  </div>
                ) : (
                  <FootButton
                    icon={PencilLine}
                    onClick={() => onByHand(scope, text.split(",")[0].slice(0, QUERY_MAX))}
                  >
                    Not here? Add “{text.split(",")[0]}” yourself
                  </FootButton>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {text && !link ? <Sources scope={scope} /> : null}
    </div>
  );
}

const rowClasses = (active: boolean) =>
  cn(
    "flex min-h-14 cursor-pointer items-center gap-3 rounded-control px-2 py-1.5",
    active && "bg-surface-muted",
  );

function FootButton({
  icon: Icon,
  onClick,
  children,
}: {
  icon: typeof PencilLine;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-2 flex min-h-10 items-center gap-3 rounded-control px-2 text-left text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
    >
      <Icon className="mx-3 size-4 shrink-0 text-ink-muted" aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </button>
  );
}

function ListSkeleton() {
  return (
    <div aria-hidden className="grid gap-1.5">
      {[60, 45, 52].map((width) => (
        <div key={width} className="flex h-14 animate-shimmer items-center gap-3">
          <span className="h-12 w-10 rounded-md bg-surface-muted" />
          <span className="grid flex-1 gap-2">
            <span className="h-3 rounded bg-surface-muted" style={{ width: `${width}%` }} />
            <span className="h-2.5 w-1/3 rounded bg-surface-muted" />
          </span>
        </div>
      ))}
    </div>
  );
}

const OWN = ["note", "quote", "image", "pdf"] as const;

/** What's written or uploaded rather than found. */
function AddYourOwn({ onAdd }: { onAdd: (type: AddType) => void }) {
  return (
    <div>
      <p className="text-[0.8125rem] text-ink-muted">Or add your own</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {OWN.map((type) => {
          const { icon: Icon, label } = ADD_KINDS[type];
          return (
            <button
              key={type}
              type="button"
              onClick={() => onAdd(type)}
              className="flex items-center gap-2.5 rounded-card border border-line-strong bg-surface px-3.5 py-3 text-left text-sm font-medium text-ink transition-colors hover:bg-surface-muted sm:flex-col sm:items-start sm:gap-3"
            >
              <Icon className="size-4.5 text-ink-muted" strokeWidth={1.75} aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
      <p className="mt-5 text-[0.8125rem] leading-relaxed text-ink-muted">
        Films, shows, books, games, recipes and places are found by name and saved with their
        picture and details. A link from any site works too
        <span className="pointer-coarse:hidden">: paste it here, or straight onto any page</span>.
        Everything you save is private to you.
      </p>
    </div>
  );
}

function Sources({ scope }: { scope: Scope }) {
  const sources = sourcesOf(scope);
  return (
    <p className="text-xs text-ink-subtle">
      Results from{" "}
      {sources.map(({ name, url }, index) => (
        <span key={name}>
          {index ? (index === sources.length - 1 ? " and " : ", ") : null}
          <a href={url} target="_blank" rel="noopener noreferrer" className="hover:underline">
            {name}
          </a>
        </span>
      ))}
      .
    </p>
  );
}
