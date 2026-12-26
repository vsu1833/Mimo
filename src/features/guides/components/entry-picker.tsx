"use client";

import { Check, Globe, Lock, Plus, SearchX } from "lucide-react";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { setPublicationStatus } from "@/features/publishing/actions";
import { PublishDialog } from "@/features/publishing/components/publish-dialog";
import type { PublicRecommendation } from "@/features/publishing/types";
import { callAction, unreachable } from "@/lib/call-action";
import { nameHas } from "@/lib/text-match";
import { findRecommendations } from "../actions";
import { pickThing } from "../share-actions";
import type { GuideSource } from "../types";
import { aboutPrivate } from "./choice";
import { RecommendationThumb } from "./recommendation-thumb";

type Tab = "source" | "mine" | "everyone";

/** What's being picked, and how it's found. The default is for collections. */
export interface PickerKind {
  title: string;
  description: string;
  /** What the thing being filled is called. */
  whole: string;
  /** What's in it: "posts", "places". */
  items: string;
  /** The tab with the private saves to choose from. */
  sourceTab: string;
  sourceEmpty: string;
  search: (input: {
    query: string;
    mine: boolean;
    offset: number;
  }) => Promise<
    | { ok: true; recommendations: PublicRecommendation[]; hasMore: boolean }
    | { ok: false; error: string }
  >;
  describe: (recommendation: PublicRecommendation) => string;
  /**
   * Makes something private ready to be shown in this one, and nowhere else.
   * Without it, only what's in Community can be added.
   */
  pick?: (
    itemId: string,
  ) => Promise<{ ok: true; recommendation: PublicRecommendation } | { ok: false; error: string }>;
}

const COLLECTION: PickerKind = {
  title: "Add for others to see",
  description:
    "Of your own things, others see the title, picture, link and a short description, not your ratings, reviews or notes. Posts from Community appear as they are, with their author.",
  whole: "collection",
  items: "posts",
  sourceTab: "In this collection",
  sourceEmpty: "There's nothing of your own in this collection yet.",
  search: (input) => findRecommendations(input),
  describe: (rec) =>
    `${itemTypeMeta[rec.type].label} · ${rec.author.displayName} (@${rec.author.username})`,
  pick: (itemId) => pickThing(itemId),
};

/** A longer list of private saves gets a filter. */
const FILTER_FROM = 12;

/**
 * Finds things to add: from the collection itself, the owner's posts, or
 * anyone's. A collection takes private saves as they are and shows them
 * nowhere else (`kind.pick`); a map takes only posts, which the owner can make
 * from here through the usual dialog.
 */
export function EntryPicker({
  open,
  onClose,
  source,
  added,
  full,
  onAdd,
  replacing,
  kind = COLLECTION,
}: {
  open: boolean;
  onClose: () => void;
  source: { name: string; saves: GuideSource[]; hasMore: boolean } | null;
  /** Ids of recommendations already in the guide. */
  added: Set<string>;
  full: boolean;
  onAdd: (recommendations: PublicRecommendation[]) => void;
  /** Choosing one replacement rather than adding several. */
  replacing?: boolean;
  kind?: PickerKind;
}) {
  const [sharing, setSharing] = useState<string | null>(null);
  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        size="lg"
        title={replacing ? "Choose a replacement" : kind.title}
        description={kind.description}
        footer={
          <Button variant={replacing ? "secondary" : "primary"} onClick={onClose}>
            {replacing ? "Cancel" : "Done"}
          </Button>
        }
      >
        <PickerBody
          source={source}
          added={added}
          full={full}
          onAdd={onAdd}
          replacing={replacing}
          onShare={setSharing}
          kind={kind}
        />
      </Dialog>
      <PublishDialog
        target={sharing ? { itemId: sharing } : null}
        onClose={() => setSharing(null)}
      />
    </>
  );
}

function Row({
  type,
  image,
  title,
  detail,
  children,
}: {
  type: ItemType;
  image?: string | null;
  title: string;
  detail: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 rounded-control p-2 transition-colors hover:bg-surface-muted/60">
      <RecommendationThumb type={type} src={image} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink">{title}</span>
        <span className="flex min-w-0 items-center gap-1 truncate text-[0.8125rem] text-ink-muted">
          {detail}
        </span>
      </span>
      {children}
    </li>
  );
}

function PickerBody({
  source,
  added,
  full,
  onAdd,
  replacing,
  onShare,
  kind,
}: {
  source: { name: string; saves: GuideSource[]; hasMore: boolean } | null;
  added: Set<string>;
  full: boolean;
  onAdd: (recommendations: PublicRecommendation[]) => void;
  replacing?: boolean;
  onShare: (itemId: string) => void;
  kind: PickerKind;
}) {
  const [tab, setTab] = useState<Tab>(source ? "source" : "mine");

  const addButton = (recommendation: PublicRecommendation) =>
    added.has(recommendation.id) ? (
      <span className="inline-flex h-8 shrink-0 items-center gap-1.5 px-3 text-[0.8125rem] text-ink-muted">
        <Check className="size-4 text-sage" aria-hidden />
        Added
      </span>
    ) : (
      <Button
        variant="secondary"
        size="sm"
        disabled={full}
        aria-label={`${replacing ? "Use" : "Add"} ${recommendation.title}`}
        onClick={() => onAdd([recommendation])}
      >
        {replacing ? null : <Plus aria-hidden />}
        {replacing ? "Use this" : "Add"}
      </Button>
    );

  return (
    <div className="grid gap-4">
      <SegmentedControl<Tab>
        fill
        label="Where to look"
        value={tab}
        onChange={setTab}
        options={[
          ...(source ? [{ value: "source" as const, label: kind.sourceTab }] : []),
          { value: "mine", label: "Yours" },
          { value: "everyone", label: "Everyone" },
        ]}
      />
      {full ? (
        <p className="text-sm text-ink-muted">
          This {kind.whole} is full. Remove something to add more.
        </p>
      ) : null}
      {tab === "source" && source ? (
        <SourceList
          source={source}
          added={added}
          full={full}
          replacing={replacing}
          addButton={addButton}
          onAdd={onAdd}
          onShare={onShare}
          kind={kind}
        />
      ) : (
        <SearchList key={tab} mine={tab === "mine"} addButton={addButton} kind={kind} />
      )}
    </div>
  );
}

function SourceList({
  source,
  added,
  full,
  replacing,
  addButton,
  onAdd,
  onShare,
  kind,
}: {
  source: { name: string; saves: GuideSource[]; hasMore: boolean };
  added: Set<string>;
  full: boolean;
  replacing?: boolean;
  addButton: (recommendation: PublicRecommendation) => ReactNode;
  onAdd: (recommendations: PublicRecommendation[]) => void;
  onShare: (itemId: string) => void;
  kind: PickerKind;
}) {
  const [filter, setFilter] = useState("");
  const wanted = filter.trim();
  const saves = wanted
    ? source.saves.filter((save) =>
        [save.title, save.recommendation?.title].some((t) => t && nameHas(t, wanted)),
      )
    : source.saves;
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  /** Made ready here, since the page was loaded. */
  const [picked, setPicked] = useState<Record<string, PublicRecommendation>>({});
  const [picking, setPicking] = useState<string | null>(null);
  const shownAs = (save: GuideSource) => save.recommendation ?? picked[save.itemId] ?? null;
  const available = saves.flatMap((save) => {
    const shown = shownAs(save);
    return shown && !added.has(shown.id) ? [shown] : [];
  });
  const { pick } = kind;
  // What can be shown from here isn't called private: only where it can't.
  const listName = pick ? source.name : `${source.name} (private)`;
  const add = async (save: GuideSource) => {
    if (!pick) return;
    setPicking(save.itemId);
    const result = await callAction(() => pick(save.itemId));
    setPicking(null);
    if (!result.ok) {
      toast({ title: `“${save.title}” wasn't added`, description: result.error, tone: "error" });
      return;
    }
    setPicked((current) => ({ ...current, [save.itemId]: result.recommendation }));
    onAdd([result.recommendation]);
  };
  const republish = (id: string) =>
    startTransition(async () => {
      const result = await callAction(() => setPublicationStatus(id, "published"));
      toast(
        result.ok
          ? { title: "Published again", description: "You can add it now.", tone: "success" }
          : { title: "That didn't work", description: result.error, tone: "error" },
      );
    });

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1.5 text-sm text-ink-muted">
          {pick ? null : <Lock className="size-3.5 shrink-0" aria-hidden />}
          <span className="truncate">{listName}</span>
        </p>
        {available.length > 1 && !full && !replacing ? (
          <Button variant="ghost" size="sm" onClick={() => onAdd(available)}>
            Add all {available.length} {pick ? "that are ready" : "shared"}
          </Button>
        ) : null}
      </div>
      {source.saves.length > FILTER_FROM ? (
        <SearchField
          value={filter}
          maxLength={80}
          onChange={(event) => setFilter(event.target.value)}
          onClear={() => setFilter("")}
          aria-label={`Filter ${source.name}`}
          placeholder="Filter by name"
        />
      ) : null}
      {saves.length ? (
        <ul className="-mx-2 grid gap-0.5" aria-label={listName}>
          {saves.map((save) => {
            const shown = shownAs(save);
            return (
              <Row
                key={save.itemId}
                type={save.type}
                image={shown?.cover?.src ?? save.image}
                title={shown?.title ?? save.title}
                detail={
                  shown && !shown.onlyHere ? (
                    <>
                      <Globe className="size-3 shrink-0" aria-hidden />
                      <span className="truncate">{kind.describe(shown)}</span>
                    </>
                  ) : pick ? (
                    <span className="truncate">{aboutPrivate(save)}</span>
                  ) : (
                    <>
                      <Lock className="size-3 shrink-0" aria-hidden />
                      {save.unpublishedId
                        ? "Unpublished: can't be included"
                        : "Private: can't be included"}
                    </>
                  )
                }
              >
                {shown ? (
                  addButton(shown)
                ) : pick ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={full || picking !== null}
                    aria-label={`${replacing ? "Use" : "Add"} ${save.title}`}
                    onClick={() => void add(save)}
                  >
                    {replacing ? null : <Plus aria-hidden />}
                    {picking === save.itemId ? "Adding…" : replacing ? "Use this" : "Add"}
                  </Button>
                ) : save.unpublishedId ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    aria-label={`Publish ${save.title} again`}
                    onClick={() => republish(save.unpublishedId!)}
                  >
                    Publish again
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Share ${save.title} with Community`}
                    onClick={() => onShare(save.itemId)}
                  >
                    Share…
                  </Button>
                )}
              </Row>
            );
          })}
        </ul>
      ) : (
        <p className="px-4 py-8 text-center text-sm text-ink-muted">
          {wanted ? "Nothing matches that." : kind.sourceEmpty}
        </p>
      )}
      {source.hasMore ? (
        <p className="text-xs text-ink-muted">
          Showing the first {source.saves.length}. Find anything else you&apos;ve shared under
          Yours.
        </p>
      ) : null}
    </div>
  );
}

function SearchList({
  mine,
  addButton,
  kind,
}: {
  kind: PickerKind;
  mine: boolean;
  addButton: (recommendation: PublicRecommendation) => ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<{
    items: PublicRecommendation[];
    hasMore: boolean;
    error: string | null;
  } | null>(null);
  const [loading, startLoading] = useTransition();
  const request = useRef(0);

  const load = (text: string, offset: number) => {
    const token = ++request.current;
    startLoading(async () => {
      const result = await kind.search({ query: text, mine, offset }).catch(unreachable);
      if (token !== request.current) return;
      setState((current) => {
        if (!result.ok) {
          return {
            items: offset ? (current?.items ?? []) : [],
            hasMore: false,
            error: result.error,
          };
        }
        const before = offset ? (current?.items ?? []) : [];
        const seen = new Set(before.map((item) => item.id));
        return {
          items: [...before, ...result.recommendations.filter((item) => !seen.has(item.id))],
          hasMore: result.hasMore,
          error: null,
        };
      });
    });
  };

  // Search as you type, after a short pause (at once when first opened).
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const first = useRef(true);
  useEffect(() => {
    const timer = window.setTimeout(() => loadRef.current(query, 0), first.current ? 0 : 300);
    first.current = false;
    return () => window.clearTimeout(timer);
  }, [query]);

  return (
    <div className="grid gap-3">
      <SearchField
        value={query}
        maxLength={80}
        onChange={(event) => setQuery(event.target.value)}
        onClear={() => setQuery("")}
        aria-label={mine ? `Search your ${kind.items}` : `Search all public ${kind.items}`}
        placeholder={mine ? `Search your ${kind.items}` : "Search by title or person"}
      />
      {state?.error ? (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      ) : null}
      {!state ? (
        <div role="status" aria-label={`Loading ${kind.items}`} className="grid gap-2">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-14 w-full" />
          ))}
        </div>
      ) : state.items.length ? (
        <ul
          className="-mx-2 grid gap-0.5"
          aria-label={mine ? `Your published ${kind.items}` : `Public ${kind.items}`}
          aria-busy={loading}
        >
          {state.items.map((item) => (
            <Row
              key={item.id}
              type={item.type}
              image={item.cover?.src}
              title={item.title}
              detail={<span className="truncate">{kind.describe(item)}</span>}
            >
              {addButton(item)}
            </Row>
          ))}
        </ul>
      ) : state.error ? null : (
        <div className="flex flex-col items-center px-4 py-8 text-center text-sm text-ink-muted">
          <SearchX className="mb-2 size-5" aria-hidden />
          {query.trim()
            ? "Nothing matches that search."
            : mine
              ? `You haven't published any ${kind.items} yet. Open something in your library and choose Share.`
              : `Nobody has published any ${kind.items} yet.`}
        </div>
      )}
      {state?.hasMore ? (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={() => load(query, state.items.length)}
          >
            {loading ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
