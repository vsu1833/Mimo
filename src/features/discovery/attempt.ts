import "server-only";
import { unstable_rethrow } from "next/navigation";
import { logger } from "@/lib/logger";

/**
 * Runs a read for one part of a page. A failure is logged and returned as
 * null, so that part can say so while the rest of the page still renders.
 */
export async function attempt<T>(what: string, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    // Redirects and the like are thrown too, and belong to Next.js.
    unstable_rethrow(error);
    logger.error(`Discovery: loading ${what} failed`, {
      message: error instanceof Error ? error.message : undefined,
    });
    return null;
  }
}
