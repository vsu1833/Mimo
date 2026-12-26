import "server-only";
import { remember } from "@/lib/server/open-data";
import { extractLink, type LinkExtraction } from "./extract-link";

class WorthRetrying extends Error {
  constructor(readonly result: LinkExtraction) {
    super("Reading the link should be tried again");
  }
}

/** Public pages only, read without anyone's cookies, so these can be shared. */
const reads = remember<LinkExtraction>("links", 100, 10 * 60 * 1000);

/**
 * `extractLink`, remembered for a few minutes: a link is read when it's pasted,
 * for its preview, and again when it's saved a moment later.
 */
export async function readLink(url: string): Promise<LinkExtraction> {
  try {
    return await reads(url, async () => {
      const result = await extractLink(url);
      if (result.retryable) throw new WorthRetrying(result);
      return result;
    });
  } catch (error) {
    if (error instanceof WorthRetrying) return error.result;
    throw error;
  }
}
