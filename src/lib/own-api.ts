/**
 * Asks one of the app's own endpoints from the browser. For looking things up:
 * unlike Server Actions, which are sent one at a time, these never hold up a
 * change that's being saved.
 */
async function ask<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

export const getJson = <T>(path: string, signal?: AbortSignal) =>
  ask<T>(path, { cache: "no-store", signal });

export const postJson = <T>(path: string, body: unknown, signal?: AbortSignal) =>
  ask<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
