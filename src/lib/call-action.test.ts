import { afterEach, describe, expect, it, vi } from "vitest";
import { callAction, callSave, OFFLINE, SESSION_ENDED, unreachable } from "./call-action";
import { PAGE_OVERLAP, pageStart } from "./paging";
import { unchangedFields } from "./unchanged";

describe("callAction", () => {
  it("passes results through", async () => {
    expect(await callAction(async () => ({ ok: true, id: "1" }))).toEqual({ ok: true, id: "1" });
  });

  it("turns a lost connection into a failed result", async () => {
    const result = await callAction(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(result).toEqual({ ok: false, error: OFFLINE });
  });

  it("says when the session ended, which no connection check would fix", async () => {
    // Next rejects with the text of the proxy's answer.
    const ended = () => Promise.reject(new Error(SESSION_ENDED));
    expect(await callAction(ended)).toEqual({ ok: false, error: SESSION_ENDED });
    expect(await ended().catch(unreachable)).toEqual({ ok: false, error: SESSION_ENDED });
  });

  it("lets redirects and other framework signals through", async () => {
    const signal = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;/login" });
    await expect(callAction(() => Promise.reject(signal))).rejects.toBe(signal);
  });
});

describe("callSave", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Whether the browser would ask before leaving the page. */
  function stubPage() {
    const page = new EventTarget();
    vi.stubGlobal("window", page);
    return () => !page.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  }

  it("asks before leaving until every change has been saved", async () => {
    const asks = stubPage();
    const finish: (() => void)[] = [];
    const save = () => callSave(() => new Promise<void>((resolve) => finish.push(resolve)));
    expect(asks()).toBe(false);
    const first = save();
    const second = save();
    expect(asks()).toBe(true);
    finish[0]();
    await first;
    expect(asks()).toBe(true);
    finish[1]();
    await second;
    expect(asks()).toBe(false);
  });

  it("stops asking when a change fails or redirects", async () => {
    const asks = stubPage();
    expect(await callSave(() => Promise.reject(new TypeError("Failed to fetch")))).toEqual({
      ok: false,
      error: OFFLINE,
    });
    expect(asks()).toBe(false);
    const signal = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;/login" });
    await expect(callSave(() => Promise.reject(signal))).rejects.toBe(signal);
    expect(asks()).toBe(false);
  });
});

describe("pageStart", () => {
  it("starts later pages a little early, and the first at the start", () => {
    expect(pageStart(0)).toBe(0);
    expect(pageStart(3)).toBe(0);
    expect(pageStart(24)).toBe(24 - PAGE_OVERLAP);
  });

  it("doesn't step over anything when entries above are taken down", () => {
    const all = Array.from({ length: 40 }, (_, i) => i);
    const shown = all.slice(0, 12);
    // Two of the first twelve disappear before the next page is asked for.
    const now = all.filter((n) => n !== 3 && n !== 7);
    const next = now.slice(pageStart(shown.length), pageStart(shown.length) + 12);
    const list = [...shown, ...next.filter((n) => !shown.includes(n))];
    expect(list).toEqual(all.slice(0, list.length));
  });
});

describe("unchangedFields", () => {
  it("names what still says what it said", () => {
    expect(
      unchangedFields(
        { title: "A", notes: "", steps: ["1"] },
        { title: "B", notes: "", steps: ["1"] },
      ),
    ).toEqual(["notes", "steps"]);
  });
});
