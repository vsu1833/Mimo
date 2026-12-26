import { X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { textLinkClasses } from "@/components/ui/button";
import { ChipCount, ChipLink } from "@/components/ui/chip";
import { ScrollRow } from "@/components/ui/scroll-row";
import { itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { getInterest, interests, type InterestId } from "@/features/profile/interests";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Facets } from "../data";
import {
  exploreHref,
  isDistinctInterest,
  MAX_TOPICS,
  toggled,
  topicName,
  type ExploreState,
} from "../filters";
import { TopicFilter } from "./topic-filter";

/** One line of chips that scrolls sideways where they don't fit. */
export function ChipRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ScrollRow
      role="group"
      aria-label={label}
      className="group/chips -mx-4 gap-2 px-4 sm:-mx-5 sm:px-5 lg:mx-0 lg:flex-wrap lg:px-0"
    >
      {children}
    </ScrollRow>
  );
}

/**
 * The kinds of things people have shared, as links that add or remove
 * themselves and keep the rest of the address. On the front page they lead to
 * everything of that kind.
 */
export function TypeRow({
  state,
  basePath,
  facets,
  counts,
}: {
  state: ExploreState;
  basePath: string;
  facets: Facets;
  /** Left out where they'd count something other than what's listed. */
  counts: boolean;
}) {
  // What's selected stays listed even if nothing matches it any more.
  const types: { type: ItemType; total: number }[] = [
    ...facets.types,
    ...state.types
      .filter((type) => !facets.types.some((facet) => facet.type === type))
      .map((type) => ({ type, total: 0 })),
  ];
  if (!types.length) return null;
  const href = (next: ItemType[]) => exploreHref(basePath, { ...state, types: next }) as Route;
  return (
    <ChipRow label="Filter by type">
      {state.view ? (
        <ChipLink href={href([])} active={!state.types.length} scroll={false}>
          All types
        </ChipLink>
      ) : null}
      {types.map((facet) => (
        <ChipLink
          key={facet.type}
          href={href(toggled(state.types, facet.type))}
          active={state.types.includes(facet.type)}
          scroll={false}
        >
          {itemTypeMeta[facet.type].plural}
          {counts ? <ChipCount>{formatCount(facet.total)}</ChipCount> : null}
        </ChipLink>
      ))}
    </ChipRow>
  );
}

/** Interests to find people by, the viewer's own first. */
export function InterestRow({
  state,
  basePath,
  viewerInterests = [],
}: {
  state: ExploreState;
  basePath: string;
  viewerInterests?: InterestId[];
}) {
  const mine = new Set<string>(viewerInterests);
  const ordered = [
    ...interests.filter((interest) => mine.has(interest.id)),
    ...interests.filter((interest) => !mine.has(interest.id)),
  ];
  const href = (interest: InterestId | null) =>
    exploreHref(basePath, { ...state, interest }) as Route;
  return (
    <ChipRow label="Find people by interest">
      <ChipLink href={href(null)} active={!state.interest} scroll={false}>
        Everyone
      </ChipLink>
      {ordered.map((interest) => {
        const id = interest.id as InterestId;
        const active = state.interest === id;
        return (
          <ChipLink key={id} href={href(active ? null : id)} active={active} scroll={false}>
            {interest.label}
          </ChipLink>
        );
      })}
    </ChipRow>
  );
}

/** Topics and interests of what's listed, behind one button. */
export function Topics({
  state,
  basePath,
  facets,
  counts,
  viewerInterests = [],
}: {
  state: ExploreState;
  basePath: string;
  /** Null when they couldn't be loaded; what's selected can still be taken off. */
  facets: Facets | null;
  counts: boolean;
  viewerInterests?: InterestId[];
}) {
  const href = (changes: Partial<ExploreState>) => exploreHref(basePath, { ...state, ...changes });
  const topics = [
    ...(facets?.topics ?? []),
    ...state.topics
      .filter((key) => !facets?.topics.some((facet) => facet.key === key))
      .map((key) => ({ key, label: topicName(key), total: 0 })),
  ].filter((topic) => state.topics.includes(topic.key) || state.topics.length < MAX_TOPICS);
  const mine = new Set<string>(viewerInterests);
  const available = [
    ...(facets?.interests ?? []).filter(
      (facet) => isDistinctInterest(facet.id) || facet.id === state.interest,
    ),
    ...(state.interest && !facets?.interests.some((facet) => facet.id === state.interest)
      ? [{ id: state.interest, total: 0 }]
      : []),
  ];
  return (
    <TopicFilter
      topics={topics.map((topic) => ({
        key: topic.key,
        label: topic.label,
        href: href({ topics: toggled(state.topics, topic.key) }),
        active: state.topics.includes(topic.key),
        total: counts ? topic.total : null,
      }))}
      interests={[
        ...available.filter((facet) => mine.has(facet.id)),
        ...available.filter((facet) => !mine.has(facet.id)),
      ].map((facet) => ({
        key: facet.id,
        label: getInterest(facet.id)!.label,
        href: href({ interest: state.interest === facet.id ? null : facet.id }),
        active: state.interest === facet.id,
        total: counts ? facet.total : null,
      }))}
    />
  );
}

/** The topics and interest applied right now, each removable. Types show in their row. */
export function ActiveFilters({
  state,
  basePath,
  facets,
  withTypes = false,
}: {
  state: ExploreState;
  basePath: string;
  facets: Facets | null;
  /** Where there's no row of types that shows them. */
  withTypes?: boolean;
}) {
  const href = (changes: Partial<ExploreState>) =>
    exploreHref(basePath, { ...state, ...changes }) as Route;
  const active: { key: string; label: string; without: Route }[] = [
    ...(withTypes ? state.types : []).map((type) => ({
      key: `type-${type}`,
      label: itemTypeMeta[type].plural,
      without: href({ types: toggled(state.types, type) }),
    })),
    ...state.topics.map((topic) => ({
      key: `topic-${topic}`,
      label: facets?.topics.find((facet) => facet.key === topic)?.label ?? topicName(topic),
      without: href({ topics: toggled(state.topics, topic) }),
    })),
    ...(state.interest
      ? [
          {
            key: "interest",
            label: getInterest(state.interest)?.label ?? "",
            without: href({ interest: null }),
          },
        ]
      : []),
  ];
  if (!active.length) return null;
  return (
    <div
      className="mt-2 flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Active filters"
    >
      {active.map((filter) => (
        <Link
          key={filter.key}
          href={filter.without}
          scroll={false}
          aria-label={`Remove ${filter.label}`}
          className="inline-flex h-7 max-w-[16rem] items-center gap-1 rounded-full bg-surface-muted pr-2 pl-2.5 text-[0.8125rem] text-ink transition-colors hover:bg-surface-sunken pointer-coarse:h-9"
        >
          <span className="truncate">{filter.label}</span>
          <X className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
        </Link>
      ))}
      <Link
        href={href({ types: [], topics: [], interest: null })}
        scroll={false}
        className={cn(textLinkClasses, "text-[0.8125rem]")}
      >
        Clear
      </Link>
    </div>
  );
}
