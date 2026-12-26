"use client";

import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";
import { useListSearch } from "@/components/shell/list-search";
import { PeopleSearch, searchHref } from "@/features/social/components/people-search";

interface ExploreSearchProps {
  query: string;
  /** What else is in the address and stays there. */
  params: Record<string, string | null>;
  /** Inside the app the box at the top searches Explore, from tablets up. */
  inApp: boolean;
}

const LABEL = "Search posts, people and collections";

export function ExploreSearch({ query, params, inApp }: ExploreSearchProps) {
  return (
    <>
      <PeopleSearch
        query={query}
        params={params}
        label={LABEL}
        placeholder="Search Explore"
        className={inApp ? "mt-3 md:hidden" : "mt-3 max-w-xl"}
      />
      {inApp ? <TopSearch query={query} params={params} /> : null}
    </>
  );
}

function TopSearch({ query, params }: Pick<ExploreSearchProps, "query" | "params">) {
  const router = useRouter();
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  const kept = JSON.stringify(params);
  const apply = useCallback(
    (next: string) =>
      startTransition(() =>
        router.replace(searchHref(pathname, JSON.parse(kept), next) as Route, { scroll: false }),
      ),
    [router, pathname, kept],
  );
  useListSearch(query, apply);
  return null;
}
