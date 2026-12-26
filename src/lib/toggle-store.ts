import { useSyncExternalStore } from "react";
import { OFFLINE, whyUnanswered } from "@/lib/call-action";

/**
 * Client-side state for an on/off relationship with a count (following
 * someone, liking a recommendation), shared by every button and count for
 * the same id on the page so they agree at once.
 *
 * A click shows its result immediately, then asks the server. Clicks made
 * while a request is in flight only record what's wanted now; when the
 * request returns, one more is sent if the server doesn't match yet. The
 * server call must be idempotent ("on" or "off", never "toggle"), so the final
 * state is always the last click, however fast people click. Failures go back
 * to the last state the server confirmed.
 */

export interface ToggleEntry {
  on: boolean;
  /** The related count (followers, likes), when known. */
  count: number | null;
  pending: boolean;
}

export interface ToggleKnown {
  on: boolean;
  count: number | null;
}

export type ToggleResult =
  { ok: true; on: boolean; count: number | null } | { ok: false; error: string; signIn?: boolean };

export type ToggleOutcome =
  { ok: true; on: boolean } | { ok: false; error: string; signIn?: boolean };

export function createToggleStore(send: (id: string, on: boolean) => Promise<ToggleResult>) {
  const entries = new Map<string, ToggleEntry>();
  const confirmed = new Map<string, ToggleKnown>();
  const wanted = new Map<string, boolean>();
  const running = new Set<string>();
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) listener();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  /** State for one id, or undefined until someone acts on it. */
  function useEntry(id: string) {
    return useSyncExternalStore(
      subscribe,
      () => entries.get(id),
      () => undefined,
    );
  }

  /**
   * Turns the relationship on or off. `known` is what the page rendered; it's
   * used until the server has answered once. Resolves with the outcome for
   * the click that started the request, and null for clicks that only
   * updated what's wanted.
   */
  async function request(
    id: string,
    on: boolean,
    known: ToggleKnown,
  ): Promise<ToggleOutcome | null> {
    if (!confirmed.has(id)) confirmed.set(id, known);
    const current = entries.get(id) ?? { ...known, pending: false };
    if (current.on !== on || !current.pending) {
      const changed = current.on !== on;
      entries.set(id, {
        on,
        count:
          changed && current.count !== null
            ? Math.max(0, current.count + (on ? 1 : -1))
            : current.count,
        pending: true,
      });
      emit();
    }

    wanted.set(id, on);
    if (running.has(id)) return null;
    running.add(id);

    let result: ToggleResult = { ok: false, error: OFFLINE };
    try {
      for (;;) {
        const want = wanted.get(id) ?? on;
        result = await send(id, want);
        if (!result.ok || wanted.get(id) === want) break;
      }
    } catch (error) {
      result = { ok: false, error: whyUnanswered(error) };
    } finally {
      running.delete(id);
      wanted.delete(id);
    }

    if (result.ok) {
      const previous = confirmed.get(id) ?? known;
      const settled = { on: result.on, count: result.count ?? previous.count };
      confirmed.set(id, settled);
      entries.set(id, { ...settled, pending: false });
      emit();
      return { ok: true, on: result.on };
    }

    const fallback = confirmed.get(id) ?? known;
    entries.set(id, { ...fallback, pending: false });
    emit();
    return result;
  }

  /** Forgets everything, so what the page renders applies again. */
  function clear() {
    entries.clear();
    confirmed.clear();
    emit();
  }

  return { useEntry, request, clear };
}

/**
 * A count shown in several places that the viewer can change (comments), so
 * a card and a page agree after the viewer adds or removes one.
 */
export function createCountStore() {
  const counts = new Map<string, number>();
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  function useCount(id: string, initial: number) {
    return useSyncExternalStore(
      subscribe,
      () => counts.get(id) ?? initial,
      () => initial,
    );
  }

  function set(id: string, value: number) {
    counts.set(id, Math.max(0, value));
    for (const listener of listeners) listener();
  }

  return { useCount, set };
}
