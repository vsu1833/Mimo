import { MIMI } from "./config.js";

/**
 * Says how a save is going, in a corner of the page: it takes no focus, blocks
 * nothing and leaves by itself. Pages extensions can't write on (the browser's
 * own, or one that was just left) get a system notification instead, except for
 * "Saving…", which is only worth saying right away.
 *
 * @param {number | undefined} tabId
 * @param {{ state: string, message: string, href?: string }} note
 * @param {{ update?: boolean }} [options] Update: only if a note is still there.
 */
export async function tell(tabId, { state, message, href }, { update = false } = {}) {
  try {
    const [shown] = await chrome.scripting.executeScript({
      target: { tabId },
      // Not after everything else on the page has loaded.
      injectImmediately: true,
      func: showNote,
      args: [{ state, message, link: href ? MIMI + href : null, update }],
    });
    if (shown?.result) return;
  } catch {
    // Said below.
  }
  if (state !== "saving" && !update) notify(message);
}

/** Says it outside the page. */
export function notify(message) {
  chrome.notifications.create("save-to-mimi", {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/128.png"),
    title: "Mimi",
    message,
  });
}

/**
 * Runs in the page, but apart from its own scripts and styles. It's sent there
 * as text, so it can't use anything from outside itself.
 */
function showNote({ state, message, link, update }) {
  if (!(document.documentElement instanceof HTMLElement)) return false;
  const before = globalThis.mimiNote;
  const replaces = before?.host.isConnected;
  if (update && !replaces) return true;
  clearTimeout(before?.timer);
  before?.host.remove();

  const make = (tag, css, text = "") => {
    const element = document.createElement(tag);
    element.style.cssText = css;
    element.textContent = text;
    return element;
  };
  const host = make(
    "div",
    "all: initial; display: block; position: fixed; inset: 16px 16px auto auto; z-index: 2147483647;" +
      "margin: 0; padding: 0; border: 0; background: none; overflow: visible; color-scheme: light;",
  );
  const box = make(
    "div",
    "display: flex; align-items: center; gap: 10px; box-sizing: border-box; max-width: 340px;" +
      "padding: 10px 14px; border-radius: 12px; background: #1f1d1a; color: #fffaf5;" +
      "font: 500 14px/1.4 system-ui, sans-serif; box-shadow: 0 6px 24px rgb(0 0 0 / 0.25);",
  );
  const colour = { refused: "#ef8478", missed: "#989187", saving: "#989187" }[state] ?? "#e28d66";
  box.setAttribute("role", state === "refused" ? "alert" : "status");
  box.append(
    make("span", `flex: none; width: 8px; height: 8px; border-radius: 50%; background: ${colour};`),
    make("span", "overflow-wrap: anywhere;", message),
  );
  if (link) {
    const view = make("a", "flex: none; color: #eea27f; text-decoration: underline;", "View");
    Object.assign(view, { href: link, target: "_blank", rel: "noopener noreferrer" });
    box.append(view);
  }
  host.attachShadow({ mode: "closed" }).append(box);
  document.documentElement.append(host);
  // Above the page's own dialogs and full-screen videos.
  host.popover = "manual";
  host.showPopover();
  if (!replaces && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    box.animate([{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1 }], 150);
  }

  const note = { host, timer: 0 };
  const leave = () => {
    if (host.matches(":hover, :focus-within")) note.timer = setTimeout(leave, 1000);
    else host.remove();
  };
  note.timer = setTimeout(leave, { saved: 3000, existing: 4000, saving: 30_000 }[state] ?? 8000);
  globalThis.mimiNote = note;
  return true;
}
