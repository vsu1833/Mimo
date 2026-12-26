import { callAction } from "@/lib/call-action";
import { inBatches } from "@/lib/in-batches";
import { SHARE_BATCH } from "../share";
import { prepareThings } from "../share-actions";

/**
 * Gets private things ready for others to see, a few at a time, since each may
 * need its picture copied. Nobody sees any of them until they're shown.
 * Resolves to what went wrong, if anything did, and stops when `stopped` says so.
 */
export async function getReady(
  itemIds: string[],
  onProgress: (words: string) => void,
  stopped: () => boolean,
): Promise<{ ok: true } | { ok: false; error: string | null }> {
  let done = 0;
  for (const batch of inBatches(itemIds, SHARE_BATCH)) {
    if (itemIds.length > SHARE_BATCH) onProgress(`Getting ${done} of ${itemIds.length} ready…`);
    const result = await callAction(() => prepareThings(batch));
    if (stopped()) return { ok: false, error: null };
    if (!result.ok) return { ok: false, error: result.error };
    done += batch.length;
  }
  return { ok: true };
}
