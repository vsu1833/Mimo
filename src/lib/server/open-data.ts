import "server-only";
import { APP_NAME } from "@/config/name";

/**
 * For asking the free, public services that search relies on: politely (few
 * requests at once, never the same one twice) and without naming anyone.
 */

type Entries<T> = Map<string, { at: number; value: Promise<T> }>;

/**
 * API routes and Server Actions are built apart, each with its own copy of this
 * file. They share what's remembered: saving something that was just looked at
 * doesn't ask for all of it again.
 */
const shared = globalThis as { keepsakeRemembers?: Map<string, Entries<unknown>> };

/** Remembers answers under a name. Only public data goes in; failures aren't kept. */
export function remember<T>(name: string, limit: number, maxAgeMs: number) {
  const all = (shared.keepsakeRemembers ??= new Map());
  if (!all.has(name)) all.set(name, new Map());
  const entries = all.get(name) as Entries<T>;
  return (key: string, load: () => Promise<T>): Promise<T> => {
    const found = entries.get(key);
    if (found && Date.now() - found.at < maxAgeMs) return found.value;
    const value = load();
    entries.delete(key);
    entries.set(key, { at: Date.now(), value });
    value.catch(() => {
      if (entries.get(key)?.value === value) entries.delete(key);
    });
    if (entries.size > limit) entries.delete(entries.keys().next().value!);
    return value;
  };
}

export const HOUR = 60 * 60 * 1000;

/** Runs at most `max` of the given tasks at once; the rest wait their turn. */
export function atMost(max: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (running < max) running += 1;
    else await new Promise<void>((resume) => waiting.push(resume));
    try {
      return await work();
    } finally {
      // Whoever waited longest takes over this place.
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}

export const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** The services ask apps to say who they are. No person is identified. */
const HEADERS = {
  "User-Agent": `${APP_NAME}/1.0 (personal library app)`,
  Accept: "application/json",
};

/**
 * Most answers take less than a second. After this long the connection is
 * probably stuck, as happens on a weak line.
 */
const STUCK_MS = 1500;

/**
 * Asks, and asks again over a new connection when the first one breaks or stays
 * silent: a stuck one rarely recovers in time. The first answer counts.
 */
async function insist<T>(ask: () => Promise<T>): Promise<T> {
  const first = ask();
  const answered = first.then(
    () => true,
    () => false,
  );
  if (await Promise.race([answered, pause(STUCK_MS)])) return first;
  return Promise.any([first, ask()]).catch((error: AggregateError) => {
    throw error.errors[0];
  });
}

/** Reads JSON; a service that says it's too busy is asked once more. */
export async function getJson<T>(url: string, timeoutMs = 8000, again = true): Promise<T> {
  const done = new AbortController();
  const signal = AbortSignal.any([done.signal, AbortSignal.timeout(timeoutMs)]);
  const { ok, status, body } = await insist(async () => {
    const response = await fetch(url, { headers: HEADERS, cache: "no-store", signal });
    // A refusal is an answer too: another connection wouldn't change it.
    const { ok, status } = response;
    return { ok, status, body: ok ? ((await response.json()) as T) : null };
  }).finally(() => done.abort());
  if (ok) return body as T;
  if (again && (status === 429 || status === 503)) {
    await pause(1000);
    return getJson<T>(url, timeoutMs, false);
  }
  throw new Error(`HTTP ${status} from ${new URL(url).hostname}`);
}
