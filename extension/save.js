import { MIMI } from "./config.js";

/**
 * Asks Mimi to save a page, a link or some words, and says how it went. The
 * browser adds your Mimi session to the request; the extension never sees it.
 *
 * @typedef {{ url?: string, title?: string, text?: string }} What
 * @typedef {object} Outcome
 * @property {"saved" | "existing" | "signed-out" | "not-theirs" | "refused" | "missed"} state
 *   Not theirs: someone else is signed in by now. Refused: Mimi won't take it.
 *   Missed: it didn't get there, or something went wrong there, so sending it
 *   again can help.
 * @property {string} message
 * @property {string | null} [account] Who's signed in, if Mimi said so.
 * @property {string} [href] Its page in Mimi.
 * @property {"unreachable" | "slow" | "trouble"} [why] It was missed.
 */

/** The longest address, title and note Mimi takes (`URL_MAX`, `TITLE_MAX`, `TEXT_MAX`). */
const URL_MAX = 2048;
const TITLE_MAX = 300;
const WORDS_MAX = 20_000;
/** The browser stops an extension that waits 30 seconds for an answer. */
const PATIENCE = 25_000;

const SAVED = "Saved to Mimi";
const WAITS = "It's kept here, and saved as soon as Mimi's back.";

/** @param {What} what */
export const keyOf = ({ url, text }) => (text ? `text:${text}` : `url:${url}`);

/** @param {string | undefined} url */
export const isMimi = (url) => url === MIMI || Boolean(url?.startsWith(`${MIMI}/`));

/** The pages Mimi shows to people who are signed out, and to nobody else. */
export const isSignInPage = (url) =>
  isMimi(url) && /^\/(login|signup|forgot-password)$/.test(new URL(url).pathname);

/**
 * Whether Mimi takes it (`parseLink`): a page on the web, not the browser's own,
 * a file or Mimi itself. Known here, because "Saved" is said before Mimi is asked.
 */
export function canSave(url) {
  if (!url || url.length > URL_MAX || isMimi(url) || !URL.canParse(url)) return false;
  const { protocol, hostname, username, password } = new URL(url);
  return (
    (protocol === "https:" || protocol === "http:") &&
    (hostname.includes(".") || hostname.startsWith("[")) &&
    !hostname.endsWith(".") &&
    !username &&
    !password
  );
}

/**
 * As much of it as Mimi takes, and what to say once it's saved.
 *
 * @param {What} given
 * @returns {{ what: What, done: string }}
 */
export function ready({ url, title, text }) {
  if (!text) return { what: { url, title: title?.slice(0, TITLE_MAX) }, done: SAVED };
  const words = text.trim();
  if (words.length <= WORDS_MAX) return { what: { text: words }, done: SAVED };
  // Never cutting a character in half.
  const start = words.slice(0, WORDS_MAX - 1).replace(/[\ud800-\udbff]$/, "");
  const count = WORDS_MAX.toLocaleString("en-US");
  return { what: { text: `${start}…` }, done: `Saved the first ${count} characters to Mimi` };
}

const ask = (body) =>
  fetch(`${MIMI}/api/library/capture`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(PATIENCE),
  });

/**
 * @param {What} what
 * @param {string | null} [owner] The only account it may be saved for.
 * @returns {Promise<Outcome>}
 */
export async function save(what, owner) {
  let response;
  try {
    response = await ask(owner ? { ...what, for: owner } : what);
  } catch (error) {
    const why = error?.name === "TimeoutError" ? "slow" : "unreachable";
    return { state: "missed", why, message: `Mimi isn't answering. ${WAITS}` };
  }
  if (response.status === 401) {
    const message = "Sign in to Mimi and this will be saved.";
    return { state: "signed-out", account: null, message };
  }
  const answer = await response.json().catch(() => null);
  const account = answer?.account;
  if (response.ok && answer?.saved) {
    const { href, existing, archived } = answer.saved;
    if (!existing) return { state: "saved", account, message: SAVED, href };
    const message = archived ? "Already in Mimi, in your Archive" : "Already in Mimi";
    return { state: "existing", account, message, href };
  }
  if (response.status >= 400 && response.status < 500 && answer?.error) {
    const state = response.status === 409 ? "not-theirs" : "refused";
    return { state, account, message: `Not saved. ${answer.error}` };
  }
  return { state: "missed", why: "trouble", message: `Something went wrong in Mimi. ${WAITS}` };
}

/**
 * Who's signed in to Mimi: null when nobody is, undefined when it doesn't say.
 * Asking for nothing saves nothing.
 */
export async function whoIsSignedIn() {
  const response = await ask({}).catch(() => null);
  if (response?.status === 401) return null;
  const answer = await response?.json().catch(() => null);
  return answer?.account;
}
