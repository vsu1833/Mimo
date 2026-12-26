/**
 * Maps someone saved here or took out again, and when, by the server's clock.
 * A page that's opened again may be the one from before.
 */
const changes = new Map<string, { saved: boolean; at: number }>();

export function mapSavedChanged(id: string, saved: boolean, at: number) {
  changes.set(id, { saved, at });
}

/** Whether a map is saved, going by a page that was read at `at`. */
export function savedSince(id: string, saved: boolean, at: number) {
  const change = changes.get(id);
  return change && change.at >= at ? change.saved : saved;
}
