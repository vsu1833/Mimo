import { MIMI } from "./config.js";
import { deliver, forget } from "./outbox.js";
import { isSignInPage, keyOf } from "./save.js";
import { tell } from "./tell.js";

/**
 * What someone wanted to save while signed out waits here, and is saved once
 * they've signed in. It's kept in the browser's memory only, for an hour or
 * until the browser closes. Mimi itself never hears of it before that: an
 * address that saves by itself could be opened by any website.
 *
 * @typedef {{ what: import("./save.js").What, at: number }} Waiting
 */

const KEEP = 60 * 60 * 1000;
/** Where signing in leads. */
const LANDING = "/saved";

const { session } = chrome.storage;

/** One at a time, so that nothing is lost or saved twice. */
let turn = Promise.resolve();
const inTurn = (job) => (turn = turn.then(job, job));

/** @returns {Promise<Waiting[]>} */
async function waiting() {
  const { waiting: all = [] } = await session.get("waiting");
  return all.filter(({ at }) => Date.now() - at < KEEP);
}

/**
 * Keeps it, and shows Mimi's sign-in page.
 *
 * @param {import("./outbox.js").Pressed} one
 * @param {string} message
 */
export const saveAfterSignIn = (one, message) =>
  inTurn(async () => {
    const { what } = one;
    const others = (await waiting()).filter((other) => keyOf(other.what) !== keyOf(what));
    await session.set({ waiting: [...others, { what, at: Date.now() }] });
    await forget(one);

    const { signInTab } = await session.get("signInTab");
    const open = signInTab ? await chrome.tabs.get(signInTab).catch(() => null) : null;
    if (open && isSignInPage(open.url)) {
      await chrome.tabs.update(open.id, { active: true });
      await chrome.windows.update(open.windowId, { focused: true });
      return tell(open.id, { state: "signed-out", message });
    }
    // Mimi sends signed-out people to its sign-in page, and back here after.
    const tab = await chrome.tabs.create({ url: MIMI + LANDING });
    await session.set({ signInTab: tab.id });
    await loaded(tab.id);
    await tell(tab.id, { state: "signed-out", message });
  });

/** On every page of Mimi that opens: saves what's waiting, if they're signed in by now. */
export const saveWaiting = (tabId, url) =>
  inTurn(async () => {
    const left = await waiting();
    const outcomes = [];
    while (left.length) {
      const outcome = await deliver({ what: left[0].what, account: null });
      if (outcome.state === "signed-out") break;
      // Saved; or kept with what else hasn't reached Mimi yet.
      outcomes.push(outcome);
      left.shift();
      await session.set({ waiting: left });
    }
    if (!outcomes.length) return;

    const problem = outcomes.find(({ state }) => state === "missed" || state === "refused");
    const outcome =
      problem ??
      (outcomes.length === 1
        ? outcomes[0]
        : { state: "saved", message: `Saved ${outcomes.length} things to Mimi` });
    await tell(tabId, outcome);
    // The page they land on was made before this was saved, so it isn't there.
    if (!problem && new URL(url).pathname === LANDING) {
      const address = MIMI + (outcome.href ?? LANDING);
      await chrome.tabs.update(tabId, { url: address });
      await loaded(tabId, address);
      await tell(tabId, { state: outcome.state, message: outcome.message });
    }
  });

/** Once a tab has loaded (this address, if given); or after a while, whatever it's doing. */
function loaded(tabId, address) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(heard);
      resolve(undefined);
    };
    const heard = (id, { status }, tab) => {
      if (id === tabId && status === "complete" && (!address || tab.url === address)) done();
    };
    const timer = setTimeout(done, 20_000);
    chrome.tabs.onUpdated.addListener(heard);
  });
}
