import { MIMI } from "./config.js";
import { deliver, findOut, keep, knownAccount, remember, retry } from "./outbox.js";
import { canSave, isMimi, isSignInPage, ready } from "./save.js";
import { saveAfterSignIn, saveWaiting } from "./sign-in.js";
import { tell } from "./tell.js";

const WEB = ["http://*/*", "https://*/*"];

/** So long someone may be left watching "Saving…". */
const PATIENCE = 3000;

/** Saves it, and says so on the page they're on. */
async function saveNow(given, tab) {
  const say = (note, options) => tell(tab?.id, note, options);
  if (!given.text?.trim() && !canSave(given.url)) {
    return say({ state: "refused", message: "This can't be saved to Mimi." });
  }
  const { what, done } = ready(given);
  const one = { what, account: await knownAccount() };
  const stays = await keep(one);
  // Someone Mimi knows doesn't wait for its answer: what's kept here will get there.
  const sure = stays && one.account !== null;
  const saving = { state: "saving", message: "Saving to Mimi…" };
  // Not waited for: saving doesn't depend on saying so.
  void say(sure ? { state: "saved", message: done } : saving);

  // Anyone else may have to sign in, but needn't watch a slow Mimi either.
  let warned = false;
  const slow = setTimeout(() => {
    if (sure || !stays) return;
    warned = true;
    const message = "Mimi is busy. This is kept here, and saved as soon as it answers.";
    void say({ state: "missed", message });
  }, PATIENCE);
  const outcome = await deliver(one);
  clearTimeout(slow);

  if (outcome.state === "missed" && (warned || !outcome.news)) return;
  if (outcome.state === "saved" || outcome.state === "existing") {
    const message = outcome.state === "saved" ? done : outcome.message;
    // Said already: now with a link to it, unless the note is gone by now.
    return say({ ...outcome, message }, { update: sure || warned });
  }
  await say(outcome);
  if (outcome.state === "signed-out") await saveAfterSignIn(one, outcome.message);
}

/** The words as they are on the page: the menu leaves out where lines end. */
async function selectedWords({ selectionText = "", frameId = 0 }, tab) {
  const bare = (text) => text.replace(/\s+/g, "");
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [frameId] },
      injectImmediately: true,
      func: () => String(getSelection()),
    });
    if (result?.trim() && bare(result).startsWith(bare(selectionText))) return result;
  } catch {
    // Not a page or frame that can be read.
  }
  return selectionText;
}

chrome.runtime.onInstalled.addListener(() => {
  // Made anew after an update, when they may exist already.
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "page",
      title: "Save this page to Mimi",
      contexts: ["page", "frame", "image", "video"],
      documentUrlPatterns: WEB,
    });
    chrome.contextMenus.create({
      id: "link",
      title: "Save this link to Mimi",
      contexts: ["link"],
      targetUrlPatterns: WEB,
    });
    chrome.contextMenus.create({
      id: "words",
      title: "Save these words to Mimi",
      contexts: ["selection"],
    });
  });
  return Promise.all([findOut(), retry()]);
});

// The button, and its keyboard shortcut.
chrome.action.onClicked.addListener((tab) => saveNow({ url: tab.url, title: tab.title }, tab));

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "link") return saveNow({ url: info.linkUrl }, tab);
  if (info.menuItemId === "words") return saveNow({ text: await selectedWords(info, tab) }, tab);
  return saveNow({ url: tab?.url ?? info.pageUrl, title: tab?.title }, tab);
});

// To what was saved, or to the sign-in page first.
chrome.notifications.onClicked.addListener(() => chrome.tabs.create({ url: `${MIMI}/saved` }));

// What didn't reach Mimi is sent again.
chrome.runtime.onStartup.addListener(() => retry());
chrome.alarms.onAlarm.addListener(() => retry());

// The browser only tells the extension the address of Mimi's own pages.
chrome.tabs.onUpdated.addListener(async (tabId, { url }) => {
  if (!url || !isMimi(url)) return;
  // Whoever leaves this page again may be someone else.
  if (isSignInPage(url)) return remember(undefined);
  await saveWaiting(tabId, url);
  await retry();
  await findOut();
});
