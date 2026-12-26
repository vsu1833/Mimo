"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CardGrid } from "@/components/ui/card-grid";
import { useToast } from "@/components/ui/toast";
import type { InterestId } from "@/features/profile/interests";
import { callAction } from "@/lib/call-action";
import { loadConnections, loadPeople } from "../actions";
import type { ConnectionDirection, DiscoverSort, PersonSummary } from "../people";
import { PersonCard } from "./user-card";

/** Where a list of people comes from, so "Load more" can ask for the next page. */
export type PeopleSource =
  | { kind: "connections"; username: string; direction: ConnectionDirection; query: string }
  | { kind: "discover"; query: string; interest: InterestId | null; sort: DiscoverSort };

/**
 * A list of real people with Follow buttons, loaded a page at a time. The
 * first page comes from the server; "Load more" fetches the next one.
 */
export function PeopleList({
  source,
  initial,
  hasMore: initialHasMore,
  viewerId,
  variant = "row",
  empty,
  label,
}: {
  source: PeopleSource;
  initial: PersonSummary[];
  hasMore: boolean;
  viewerId: string | null;
  variant?: "card" | "row";
  /** Shown when there's nobody to list. */
  empty: ReactNode;
  /** Accessible name of the list. */
  label: string;
}) {
  const toast = useToast();
  const [people, setPeople] = useState(initial);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loading, startLoading] = useTransition();
  const request = useRef(0);

  // A new search or filter (fresh server data) starts the list over.
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    setPeople(initial);
    setHasMore(initialHasMore);
  }

  const more = () => {
    const token = ++request.current;
    const offset = people.length;
    startLoading(async () => {
      const result =
        source.kind === "connections"
          ? await callAction(() =>
              loadConnections(source.username, source.direction, source.query || undefined, offset),
            )
          : await callAction(() =>
              loadPeople(
                {
                  query: source.query || undefined,
                  interest: source.interest,
                  sort: source.sort,
                },
                offset,
              ),
            );
      if (token !== request.current) return;
      if (!result.ok) {
        toast({ title: "Couldn't load more people", description: result.error, tone: "error" });
        return;
      }
      setPeople((current) => {
        const seen = new Set(current.map((person) => person.id));
        return [...current, ...result.people.filter((person) => !seen.has(person.id))];
      });
      setHasMore(result.hasMore);
    });
  };

  if (!people.length) return <>{empty}</>;

  return (
    <div className="grid gap-6">
      <CardGrid layout={variant === "card" ? "people" : "rows"} list aria-label={label}>
        {people.map((person) => (
          <li key={person.id} className="flex">
            <PersonCard person={person} viewerId={viewerId} variant={variant} className="w-full" />
          </li>
        ))}
      </CardGrid>
      {hasMore ? (
        <div className="flex justify-center">
          <Button variant="secondary" disabled={loading} onClick={more}>
            {loading ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
