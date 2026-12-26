"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { LOGIN_PATH } from "@/features/auth/routes";
import { itemDetails } from "@/features/library/details";
import { ITEM_COLUMNS, toLibraryItem } from "@/features/library/types";
import { placeCoordinates, toCoordinates, type Coordinates } from "@/features/places/location";
import { getSessionUser } from "@/features/profile/data";
import { moderationRefusal } from "@/features/safety/types";
import { logger } from "@/lib/logger";
import { viewerDataChanged } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";
import { publicationIdSchema } from "./schema";

/**
 * The public map location of a place recommendation: off until its owner turns
 * it on, for one recommendation at a time, with a spot they reviewed. The
 * saved place's private coordinates are only ever shown back to their owner
 * here as a possible starting point; nothing copies them.
 */

export interface LocationSharing {
  title: string;
  category: string | null;
  published: boolean;
  /** What's public now, or null while sharing is off. */
  shared: Coordinates | null;
  /** The owner's private pin on the saved place, for their eyes only. */
  saved: Coordinates | null;
}

type Failure = { ok: false; error: string };

const NOT_FOUND = "That place no longer exists. It may have been deleted in another window.";
const FAILED = "Something went wrong on our side. Please try again.";

const spotSchema = z
  .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
  .strict()
  .refine(({ lat, lng }) => toCoordinates(lat, lng) !== null);

async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect(`${LOGIN_PATH}?error=session_expired`);
  return user;
}

function failed(
  action: string,
  error: { code?: string; message?: string; hint?: string },
): Failure {
  const refusal = moderationRefusal(error);
  if (refusal) return { ok: false, error: refusal };
  // Never log the coordinates themselves.
  logger.error(`Location sharing: ${action} failed`, { code: error.code });
  return { ok: false, error: FAILED };
}

export async function loadLocationSharing(
  id: string,
): Promise<{ ok: true; sharing: LocationSharing } | Failure> {
  const user = await requireUser();
  const parsedId = publicationIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const [publication, location] = await Promise.all([
    db
      .from("publications")
      .select("title, status, details, item_id")
      .eq("id", parsedId.data)
      .eq("user_id", user.id)
      .eq("type", "place")
      .maybeSingle(),
    db
      .from("publication_locations")
      .select("latitude, longitude")
      .eq("publication_id", parsedId.data)
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);
  const error = publication.error ?? location.error;
  if (error) return failed("loading", error);
  if (!publication.data) return { ok: false, error: NOT_FOUND };

  let saved: Coordinates | null = null;
  if (publication.data.item_id) {
    const { data: item, error: itemError } = await db
      .from("items")
      .select(ITEM_COLUMNS)
      .eq("id", publication.data.item_id)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (itemError) return failed("loading", itemError);
    if (item) saved = placeCoordinates(itemDetails(toLibraryItem(item)));
  }
  const details = publication.data.details;
  const category =
    details && typeof details === "object" && !Array.isArray(details)
      ? details.place_category
      : null;
  return {
    ok: true,
    sharing: {
      title: publication.data.title,
      category: typeof category === "string" ? category : null,
      published: publication.data.status === "published",
      shared: location.data ? toCoordinates(location.data.latitude, location.data.longitude) : null,
      saved,
    },
  };
}

/** Turns sharing on with this spot, or moves the shared one. */
export async function shareLocation(
  id: string,
  spot: Coordinates,
): Promise<{ ok: true; location: Coordinates } | Failure> {
  await requireUser();
  const parsedId = publicationIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const parsed = spotSchema.safeParse(spot);
  if (!parsed.success) return { ok: false, error: "Choose a spot on the map first." };
  const { lat, lng } = parsed.data;
  const db = await createClient();
  const { error } = await db.rpc("share_place_location", {
    p_publication_id: parsedId.data,
    p_latitude: lat,
    p_longitude: lng,
  });
  if (error) {
    if (error.code === "P0002") return { ok: false, error: NOT_FOUND };
    return failed("sharing", error);
  }
  viewerDataChanged();
  return { ok: true, location: { lat, lng } };
}

/** Turns sharing off: the location is gone from every public page at once. */
export async function stopSharingLocation(id: string): Promise<{ ok: true } | Failure> {
  const user = await requireUser();
  const parsedId = publicationIdSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: NOT_FOUND };
  const db = await createClient();
  const { error } = await db
    .from("publication_locations")
    .delete()
    .eq("publication_id", parsedId.data)
    .eq("user_id", user.id);
  if (error) return failed("stopping", error);
  viewerDataChanged();
  return { ok: true };
}
