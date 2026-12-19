"use client";

import {
  BookOpen,
  Clapperboard,
  Compass,
  MapPin,
  Palette,
  SearchX,
  Sparkles,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { useDeferredValue, useState } from "react";
import { SectionHeader } from "@/components/layout/page-header";
import { Rail } from "@/components/layout/rail";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchField } from "@/components/ui/search-field";
import { ContentGrid } from "@/features/content/components/content-grid";
import { describeItem } from "@/features/content/content-meta";
import type { ContentItem, ContentKind } from "@/features/content/types";
import { CollectionCard } from "@/features/social/components/collection-card";
import { UserCard } from "@/features/social/components/user-card";
import { getSampleItems, sampleContent } from "@/fixtures/content";
import {
  exploreCategories,
  getCollectionImages,
  getSamplePerson,
  sampleCollections,
  samplePeople,
  samplePersonPreviews,
} from "@/fixtures/social";

type Category = (typeof exploreCategories)[number];

const categoryIcons: Record<Category, LucideIcon> = {
  "For you": Sparkles,
  "Food & drink": UtensilsCrossed,
  Places: MapPin,
  "Film & TV": Clapperboard,
  Books: BookOpen,
  Design: Palette,
  Travel: Compass,
};

const categoryKinds: Record<Category, ContentKind[] | null> = {
  "For you": null,
  "Food & drink": ["recipe", "video"],
  Places: ["place"],
  "Film & TV": ["film"],
  Books: ["book", "quote"],
  Design: ["product", "image"],
  Travel: ["place", "article", "image"],
};

const trending = sampleContent.filter((item) => !item.archived && item.kind !== "note");
const featuredCollections = sampleCollections.filter((c) => c.visibility === "public");

function matches(item: ContentItem, query: string) {
  const haystack = [item.title, ...describeItem(item)].join(" ").toLowerCase();
  return haystack.includes(query);
}

export function ExploreView() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category>("For you");
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());

  const kinds = categoryKinds[category];
  const items = trending.filter(
    (item) =>
      (!kinds || kinds.includes(item.kind)) && (!deferredQuery || matches(item, deferredQuery)),
  );
  const people = deferredQuery
    ? samplePeople.filter((p) => `${p.name} ${p.username}`.toLowerCase().includes(deferredQuery))
    : samplePeople;
  const collections = deferredQuery
    ? featuredCollections.filter((c) => c.title.toLowerCase().includes(deferredQuery))
    : featuredCollections;
  const isFiltering = Boolean(deferredQuery) || category !== "For you";
  const nothingFound = items.length === 0 && people.length === 0 && collections.length === 0;

  return (
    <>
      <div className="mt-8 grid gap-4">
        <form role="search" onSubmit={(event) => event.preventDefault()} className="max-w-2xl">
          <label htmlFor="explore-search" className="sr-only">
            Search people, collections and saves
          </label>
          <SearchField
            id="explore-search"
            size="lg"
            placeholder="Search people, collections and things to love"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onClear={() => setQuery("")}
          />
        </form>
        <div
          role="group"
          aria-label="Categories"
          className="-mx-4 scrollbar-none flex gap-2 overflow-x-auto fade-x px-4 sm:mx-0 sm:flex-wrap sm:[mask-image:none] sm:px-0"
        >
          {exploreCategories.map((name) => {
            const Icon = categoryIcons[name];
            return (
              <Chip key={name} active={category === name} onClick={() => setCategory(name)}>
                <Icon aria-hidden />
                {name}
              </Chip>
            );
          })}
        </div>
      </div>

      {nothingFound ? (
        <EmptyState
          className="mt-12"
          icon={SearchX}
          title="No matches"
          description={`Nothing in Explore matches “${query.trim()}”. Try a different word or category.`}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setQuery("");
                setCategory("For you");
              }}
            >
              Clear search
            </Button>
          }
        />
      ) : null}

      {!isFiltering || (deferredQuery && collections.length) ? (
        <section className="mt-12" aria-labelledby="featured-heading">
          <SectionHeader
            id="featured-heading"
            title="Featured collections"
            description="Guides and lists curated by the community."
          />
          <Rail label="Featured collections">
            {collections.map((collection, index) => (
              <CollectionCard
                key={collection.id}
                collection={collection}
                images={getCollectionImages(collection)}
                preload={index === 0}
                owner={getSamplePerson(collection.ownerId)}
                className="w-72 sm:w-80"
              />
            ))}
          </Rail>
        </section>
      ) : null}

      {!isFiltering || (deferredQuery && people.length) ? (
        <section className="mt-12" aria-labelledby="people-heading">
          <SectionHeader
            id="people-heading"
            title="People to follow"
            description="Tastemakers with a point of view."
          />
          <Rail label="People to follow" className="items-stretch">
            {people.map((person) => {
              return (
                <UserCard
                  key={person.id}
                  user={person}
                  previews={getSampleItems(samplePersonPreviews[person.id] ?? []).flatMap((item) =>
                    item.image ? [item.image] : [],
                  )}
                  className="w-72"
                />
              );
            })}
          </Rail>
        </section>
      ) : null}

      {items.length ? (
        <section className="mt-12" aria-labelledby="trending-heading">
          <SectionHeader
            id="trending-heading"
            title={
              isFiltering ? (category === "For you" ? "Results" : category) : "Trending this week"
            }
            description={
              isFiltering
                ? `${items.length} things people love`
                : "What the community is saving right now."
            }
          />
          <ContentGrid items={items} columns="wide" hideActions />
        </section>
      ) : null}
    </>
  );
}
