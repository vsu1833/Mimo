import { APP_NAME } from "@/config/name";

/** What a Server Action resolves to when the server couldn't be reached. */
export interface Unreachable {
  ok: false;
  error: string;
  // So a result can still be asked for details that only the server gives.
  fieldErrors?: undefined;
  existingId?: undefined;
  conflict?: undefined;
  signIn?: undefined;
  field?: undefined;
}

export const OFFLINE = `We couldn't reach ${APP_NAME}. Check your connection and try again.`;

/**
 * What the proxy answers when a page that's still open sends a change after its
 * session ended. A redirect would lose what was typed; this is shown instead.
 */
export const SESSION_ENDED =
  "Your session has ended. Log in again in another tab, then try once more.";

/** Why a Server Action was never answered, in words. */
export const whyUnanswered = (error: unknown) =>
  error instanceof Error && error.message === SESSION_ENDED ? SESSION_ENDED : OFFLINE;

/**
 * What a Server Action comes to when it was never answered. Framework signals
 * (e.g. a redirect to sign in) must keep propagating.
 */
export function unreachable(error: unknown): Unreachable {
  if (error && typeof error === "object" && "digest" in error) throw error;
  return { ok: false, error: whyUnanswered(error) };
}

/**
 * Runs a Server Action from the browser. Losing the connection rejects its
 * promise, and a rejection inside a transition replaces the whole page with
 * the error screen, taking unsaved typing with it. Here it becomes an
 * ordinary failed result instead, to be shown like any other.
 */
export async function callAction<T>(action: () => Promise<T>): Promise<T | Unreachable> {
  try {
    return await action();
  } catch (error) {
    return unreachable(error);
  }
}

let saving = 0;
const holdPage = (event: Event) => event.preventDefault();

/**
 * `callAction` for something the person changed. Server Actions are sent one
 * at a time, so a change can still be waiting its turn when the page is closed
 * or reloaded, and would be lost: until it's done, the browser asks first.
 * Counted here rather than in a component, so closing a dialog doesn't end it.
 */
export async function callSave<T>(action: () => Promise<T>): Promise<T | Unreachable> {
  if (saving++ === 0) window.addEventListener("beforeunload", holdPage);
  try {
    return await callAction(action);
  } finally {
    if (--saving === 0) window.removeEventListener("beforeunload", holdPage);
  }
}
