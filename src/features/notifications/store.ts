import { useSyncExternalStore } from "react";
import { unreachable } from "@/lib/call-action";
import { dismiss, markRead } from "./actions";
import type { Notification } from "./types";

/**
 * What the viewer has read and cleared, shared by the bell, its popover and
 * the notifications page so they always agree. Changes show at once and are
 * put back if the server refuses them.
 */

interface State {
  /** Null until it's been loaded. */
  unread: number | null;
  read: ReadonlySet<string>;
  cleared: ReadonlySet<string>;
  /** Everything up to these moments is read / cleared. */
  readUntil: number;
  clearedUntil: number;
}

const initial: State = {
  unread: null,
  read: new Set(),
  cleared: new Set(),
  readUntil: 0,
  clearedUntil: 0,
};

let state = initial;
/** Goes up whenever the server says how many are unread. */
let counted = 0;
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getNotificationState = () => state;

export function useNotificationState() {
  return useSyncExternalStore(subscribe, getNotificationState, () => initial);
}

export function setUnread(unread: number) {
  counted += 1;
  if (unread !== state.unread) set({ unread });
}

/** For when someone else might be signed in next. */
export function resetNotifications() {
  set(initial);
}

/** A loaded list with the changes made since applied to it. */
export function applyState(notifications: Notification[], current: State): Notification[] {
  return notifications.flatMap((notification) => {
    const at = Date.parse(notification.createdAt);
    if (current.cleared.has(notification.id) || at <= current.clearedUntil) return [];
    const read = notification.read || current.read.has(notification.id) || at <= current.readUntil;
    return [read === notification.read ? notification : { ...notification, read }];
  });
}

const without = (ids: ReadonlySet<string>, id: string) =>
  new Set([...ids].filter((other) => other !== id));

/**
 * Applies a change now, sends it, and undoes it on failure. `undo` takes back
 * only this change: others may have been made, and accepted, while it was on
 * its way. Returns an error to show.
 */
async function change(
  next: Partial<State>,
  undo: (current: State) => Partial<State>,
  send: () => ReturnType<typeof markRead>,
): Promise<string | null> {
  const before = state.unread;
  set(next);
  const taken = (before ?? 0) - (state.unread ?? 0);
  const countedAt = counted;
  const result = await send().catch(unreachable);
  if (result.ok) {
    setUnread(result.unread);
    return null;
  }
  set({
    ...undo(state),
    // A count from the server since then never included this change.
    ...(state.unread !== null && counted === countedAt ? { unread: state.unread + taken } : {}),
  });
  return result.error;
}

const fewer = (by: number) => (state.unread === null ? null : Math.max(0, state.unread - by));

export function readOne(notification: Notification) {
  if (notification.read) return Promise.resolve(null);
  const { id } = notification;
  return change(
    { read: new Set([...state.read, id]), unread: fewer(1) },
    (current) => ({ read: without(current.read, id) }),
    () => markRead({ ids: [id] }),
  );
}

export function clearOne(notification: Notification) {
  const { id } = notification;
  return change(
    { cleared: new Set([...state.cleared, id]), unread: fewer(notification.read ? 0 : 1) },
    (current) => ({ cleared: without(current.cleared, id) }),
    () => dismiss({ ids: [id] }),
  );
}

/** `until` is the newest notification the viewer can see, so later ones stay unread. */
export function readAll(until: string) {
  const before = state.readUntil;
  const at = Date.parse(until);
  return change(
    { readUntil: at, unread: 0 },
    (current) => (current.readUntil === at ? { readUntil: before } : {}),
    () => markRead({ until }),
  );
}

export function clearAll(until: string) {
  const before = state.clearedUntil;
  const at = Date.parse(until);
  return change(
    { clearedUntil: at, unread: 0 },
    (current) => (current.clearedUntil === at ? { clearedUntil: before } : {}),
    () => dismiss({ until }),
  );
}
