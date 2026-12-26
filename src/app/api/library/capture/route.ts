import { NextResponse, type NextRequest } from "next/server";
import { readInstantSave, saveInstantly } from "@/features/library/instant";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";
import { viewerDataOutdated } from "@/lib/server/viewer-cache";
import { createClient } from "@/lib/supabase/server";

/**
 * Saves a link or a few words right away, for the browser extension. Websites
 * can't: nothing gets into someone's saves because they visited a page, so
 * only a request that says it comes from an extension is listened to (pages
 * can't choose their `Origin`).
 */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers });

  if (!request.headers.get("origin")?.startsWith("chrome-extension://")) {
    return answer({ error: "Only the browser extension can do this." }, 403);
  }
  const user = await getSessionUser();
  if (!user) return answer({ error: "Sign in first." }, 401);

  // Whose it is: what couldn't be sent waits in the browser, and is sent again
  // when someone else may be signed in there.
  const account = user.id;
  const asked = await request.json().catch(() => null);
  if (asked?.for && asked.for !== account) {
    return answer({ error: "Someone else is signed in.", account }, 409);
  }
  const read = readInstantSave(asked);
  if ("error" in read) return answer({ error: read.error, account }, 400);
  try {
    const saved = await saveInstantly(await createClient(), user.id, read.what);
    if (!saved.existing) viewerDataOutdated();
    return answer({ saved, account });
  } catch (error) {
    // Only what kind of error it was: its details can quote what was being saved.
    const { code, message } = error as { code?: string; message?: string };
    logger.error("Instant save failed", { code, message });
    return answer({ error: "Something went wrong on our side. Please try again." }, 500);
  }
}
