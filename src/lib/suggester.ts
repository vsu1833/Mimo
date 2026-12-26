/**
 * Suggestions while typing, without React so it can be tested on its own. It
 * waits for a pause, asks once, drops answers to what is no longer typed,
 * remembers what it was told, and says so when a service is slow or fails.
 */

export type SuggestProblem = "offline" | "busy" | "failed";

/** A service that asked for a pause. */
export class BusyError extends Error {
  constructor(host: string) {
    super(`${host} is busy`);
    this.name = "BusyError";
  }
}

export interface SuggestState<T> {
  status: "idle" | "loading" | "ready" | "failed";
  /** What the items answer, or what is being asked. */
  query: string;
  items: T[];
  /** What's still being waited for, or couldn't be reached. */
  note: string | null;
  /** It's taking longer than it should. */
  slow: boolean;
  problem: SuggestProblem | null;
}

export interface SuggesterOptions<T> {
  /**
   * `show` may be called with what's been found so far, and a note about the
   * rest. An answer that ends with a note isn't complete, so it's asked again
   * next time.
   */
  load(
    query: string,
    signal: AbortSignal,
    show: (items: T[], note?: string | null) => void,
  ): Promise<T[]>;
  keyOf(item: T): string;
  /** Which of the items already shown also answer the longer query. */
  narrow?(query: string, items: T[]): T[];
  minLength?: number;
  delayMs?: number;
  slowMs?: number;
}

export interface Suggester<T> {
  type(text: string): void;
  /** Asks again right away, for example after a failure. */
  retry(): void;
  /** Stops asking and forgets what is shown. */
  clear(): void;
  /** While something is being picked, what's shown stays put: new answers go below it. */
  hold(on: boolean): void;
  getState(): SuggestState<T>;
  subscribe(listener: () => void): () => void;
}

const REMEMBER = 100;

export const tidyQuery = (text: string) => text.replace(/\s+/g, " ").trim();

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export function createSuggester<T>(options: SuggesterOptions<T>): Suggester<T> {
  const { load, keyOf, narrow, minLength = 2, delayMs = 250, slowMs = 2500 } = options;
  const idle: SuggestState<T> = {
    status: "idle",
    query: "",
    items: [],
    note: null,
    slow: false,
    problem: null,
  };
  const known = new Map<string, T[]>();
  const listeners = new Set<() => void>();
  let state = idle;
  let held = false;
  let running: AbortController | null = null;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  let patience: ReturnType<typeof setTimeout> | undefined;

  const set = (next: SuggestState<T>) => {
    state = next;
    for (const listener of listeners) listener();
  };

  const distinct = (items: T[]) => {
    const seen = new Set<string>();
    return items.filter((item) => {
      const key = keyOf(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  const stop = () => {
    clearTimeout(waiting);
    clearTimeout(patience);
    running?.abort();
    running = null;
  };

  async function ask(query: string) {
    stop();
    const mine = new AbortController();
    running = mine;
    // Only the latest question may change what is shown.
    const current = () => running === mine;
    const place = (found: T[]) => distinct(held ? [...state.items, ...found] : found);
    patience = setTimeout(() => {
      if (current()) set({ ...state, slow: true });
    }, slowMs);
    try {
      const found = await load(query, mine.signal, (sofar, note = null) => {
        if (current()) set({ ...state, items: place(sofar), note });
      });
      if (!current()) return;
      const { note } = state;
      known.delete(query.toLowerCase());
      if (!note) known.set(query.toLowerCase(), distinct(found));
      if (known.size > REMEMBER) known.delete(known.keys().next().value!);
      stop();
      set({ status: "ready", query, items: place(found), note, slow: false, problem: null });
    } catch (error) {
      if (!current()) return;
      stop();
      set({
        ...state,
        status: "failed",
        slow: false,
        problem: isOffline() ? "offline" : error instanceof BusyError ? "busy" : "failed",
      });
    }
  }

  return {
    type(text) {
      const query = tidyQuery(text);
      if (query === state.query && state.status !== "failed") return;
      stop();
      if (query.length < minLength) {
        if (state !== idle) set(idle);
        return;
      }
      const remembered = known.get(query.toLowerCase());
      if (remembered) {
        set({ status: "ready", query, items: remembered, note: null, slow: false, problem: null });
        return;
      }
      // What's shown and still fits stays, so the list doesn't blink.
      const items = narrow ? narrow(query, state.items) : [];
      set({ status: "loading", query, items, note: null, slow: false, problem: null });
      waiting = setTimeout(() => void ask(query), delayMs);
    },
    retry() {
      if (!state.query) return;
      set({ ...state, status: "loading", note: null, slow: false, problem: null });
      void ask(state.query);
    },
    clear() {
      stop();
      if (state !== idle) set(idle);
    },
    hold(on) {
      held = on;
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
