"use server";

import { z } from "zod";
import { isItemType } from "@/features/library/item-types";
import { interestIds } from "@/features/profile/interests";
import { PEOPLE_QUERY_MAX } from "@/features/social/people";
import { parseTimestamp } from "@/lib/cursor";
import { logger } from "@/lib/logger";
import { pageStart } from "@/lib/paging";
import {
  listDiscovery,
  listDiscoveryCollections,
  type CollectionsPage,
  type DiscoveryPage,
} from "./data";
import {
  COLLECTION_SORTS,
  isTopicKey,
  MAX_TOPICS,
  RECOMMENDATION_SORTS,
  type CollectionSort,
  type DiscoveryFilters,
  type RecommendationSort,
} from "./filters";

/**
 * Later pages of Explore's lists. Open to anyone, like the pages themselves:
 * they only read published, public content. Input is validated here and
 * limited again by the database.
 */

const filtersSchema = z.object({
  query: z.string().max(PEOPLE_QUERY_MAX),
  types: z.array(z.string().refine(isItemType)).max(18),
  topics: z.array(z.string().refine(isTopicKey)).max(MAX_TOPICS),
  interest: z.enum(interestIds).nullable(),
});
const positionSchema = z.object({
  offset: z.number().int().min(0).max(10000),
  asOf: z.string().refine((value) => parseTimestamp(value) !== null),
});

type Failure = { ok: false; error: string };
const INVALID: Failure = { ok: false, error: "Those filters aren't valid." };

function failed(what: string, error: unknown): Failure {
  logger.error(`Discovery: loading ${what} failed`, {
    message: error instanceof Error ? error.message : undefined,
  });
  return { ok: false, error: "Something went wrong on our side. Please try again." };
}

export interface Position {
  offset: number;
  asOf: string;
}

/** The next page of recommendations. */
export async function loadDiscovery(
  sort: RecommendationSort,
  filters: DiscoveryFilters,
  position: Position,
): Promise<({ ok: true } & DiscoveryPage) | Failure> {
  const input = z
    .object({
      sort: z.enum(RECOMMENDATION_SORTS),
      filters: filtersSchema,
      position: positionSchema,
    })
    .safeParse({ sort, filters, position });
  if (!input.success) return INVALID;
  try {
    const page = await listDiscovery(input.data.sort, input.data.filters as DiscoveryFilters, {
      ...input.data.position,
      offset: pageStart(input.data.position.offset),
    });
    return { ok: true, ...page };
  } catch (error) {
    return failed("recommendations", error);
  }
}

/** The next page of public collections. */
export async function loadDiscoveryCollections(
  sort: CollectionSort,
  filters: DiscoveryFilters,
  position: Position,
): Promise<({ ok: true } & CollectionsPage) | Failure> {
  const input = z
    .object({ sort: z.enum(COLLECTION_SORTS), filters: filtersSchema, position: positionSchema })
    .safeParse({ sort, filters, position });
  if (!input.success) return INVALID;
  try {
    const page = await listDiscoveryCollections(
      input.data.sort,
      input.data.filters as DiscoveryFilters,
      { ...input.data.position, offset: pageStart(input.data.position.offset) },
    );
    return { ok: true, ...page };
  } catch (error) {
    return failed("collections", error);
  }
}
