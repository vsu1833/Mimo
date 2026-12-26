/**
 * Removes what arrived of uploads that came to nothing. What broke an upload
 * is often the connection, and removing it needs that too: those are tried
 * again once it's back, or after the next upload that works.
 */
export function createDiscarder(remove: (uploadId: string) => Promise<void>) {
  const waiting = new Set<string>();
  const retry = async () => {
    await Promise.all(
      [...waiting].map((id) =>
        remove(id).then(
          () => void waiting.delete(id),
          () => {},
        ),
      ),
    );
  };
  return {
    async discard(uploadId: string) {
      waiting.add(uploadId);
      await retry();
      if (waiting.size) globalThis.addEventListener?.("online", retry, { once: true });
    },
    retry,
  };
}
