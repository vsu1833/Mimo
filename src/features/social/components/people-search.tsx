"use client";

import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { SearchField } from "@/components/ui/search-field";
import { cn } from "@/lib/utils";
import { normalizePeopleQuery } from "../people";

const DEBOUNCE_MS = 300;

/** The address of a search, with everything else that's in it. */
export function searchHref(
  pathname: string,
  params: Record<string, string | null | undefined>,
  query: string,
) {
  const search = new URLSearchParams();
  for (const [key, entry] of Object.entries(params)) if (entry) search.set(key, entry);
  const next = normalizePeopleQuery(query);
  if (next) search.set("q", next);
  return search.size ? `${pathname}?${search}` : pathname;
}

/**
 * A search box that keeps its value in the address (`?q=`), so the server
 * returns the matches and results can be shared or revisited. `params` are the
 * other query parameters to keep.
 */
export function PeopleSearch({
  query,
  params = {},
  label,
  placeholder,
  size = "md",
  className,
}: {
  query: string;
  params?: Record<string, string | null | undefined>;
  label: string;
  placeholder: string;
  size?: "md" | "lg";
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [value, setValue] = useState(query);
  const [pending, startTransition] = useTransition();

  // Back/forward navigation changes the query from outside.
  const [previousQuery, setPreviousQuery] = useState(query);
  if (previousQuery !== query) {
    setPreviousQuery(query);
    if (normalizePeopleQuery(value) !== query) setValue(query);
  }

  const paramsKey = JSON.stringify(params);
  useEffect(() => {
    const next = normalizePeopleQuery(value);
    if (next === query) return;
    const timer = window.setTimeout(() => {
      const href = searchHref(pathname, JSON.parse(paramsKey) as typeof params, next);
      startTransition(() => router.replace(href as Route, { scroll: false }));
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [value, query, paramsKey, pathname, router]);

  return (
    <form
      role="search"
      onSubmit={(event) => event.preventDefault()}
      className={cn("w-full", className)}
      aria-busy={pending}
    >
      <label htmlFor="people-search" className="sr-only">
        {label}
      </label>
      <SearchField
        id="people-search"
        size={size}
        placeholder={placeholder}
        value={value}
        maxLength={80}
        onChange={(event) => setValue(event.target.value)}
        onClear={() => setValue("")}
      />
    </form>
  );
}
