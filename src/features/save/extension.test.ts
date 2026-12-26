import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseLink } from "@/features/library/links";

/**
 * The browser extension (`extension/`), in a browser that's made up here. What
 * Mimi does with its requests: `tests/integration/instant-save.test.ts`.
 */

const MIMI = "http://localhost:3001";
const PAGE = { id: 1, windowId: 1, url: "https://example.com/tea", title: "Tea" };
const WHAT = { url: PAGE.url, title: PAGE.title };
const HREF = "/saved/11111111-1111-4111-8111-111111111111";
const [ANA, BO] = ["ana", "bo"];

type Listener = (...args: unknown[]) => unknown;
type Note = { state: string; message: string; link: string | null; update: boolean };
type Kept = { what: object; account: string | null; tries: number };
interface Tab {
  id: number;
  windowId?: number;
  url: string;
  title?: string;
}

let heard: Record<"installed" | "startup" | "button" | "menu" | "alarm" | "notification", Listener>;
let onUpdated: Set<Listener>;
let tabs: Map<number, Tab>;
/** What was said on which tab. */
let notes: { tabId: number; note: Note }[];
let systemNotes: string[];
let menu: { id: string }[];
/** Tabs the extension can't write on. */
let closed: Set<number>;
let selection: string;
/** What's still there after the browser was closed. */
let disk: { account?: string | null; outbox?: Kept[] };
let diskFull: boolean;
/** In how many minutes the extension wants to be woken. */
let alarm: number | null;
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

const json = (body: unknown, status = 200) => Promise.resolve(Response.json(body, { status }));
const saved = (more = {}) =>
  json({ saved: { href: HREF, existing: false, archived: false, ...more }, account: ANA });
const signedOut = () => json({ error: "Sign in first." }, 401);
const nothingToSave = () => json({ error: "There's nothing to save.", account: ANA }, 400);
const noConnection = () => Promise.reject(new TypeError("Failed to fetch"));
const noAnswer = () => Promise.reject(new DOMException("Timed out", "TimeoutError"));
const trouble = () => json({ error: "Internal words" }, 500);

const sent = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)));
const states = (tabId = PAGE.id) =>
  notes.filter((one) => one.tabId === tabId).map(({ note }) => note.state);
const lastNote = () => notes.at(-1)!;

/** A tab goes somewhere, as far as the browser tells the extension. */
async function go(id: number, url: string) {
  tabs.set(id, { ...tabs.get(id), id, url });
  const tell = (change: object) =>
    Promise.all([...onUpdated].map((listener) => listener(id, change, tabs.get(id))));
  const told = tell({ status: "loading", url });
  await tell({ status: "complete" });
  return told;
}

const storage = (store: Record<string, unknown>, full = () => false) => ({
  get: async (key: string) => (key in store ? { [key]: structuredClone(store[key]) } : {}),
  set: async (values: object) => {
    if (full()) throw new Error("No space left on device");
    Object.assign(store, structuredClone(values));
  },
  remove: async (key: string) => void delete store[key],
});

/** The browser opens, with what's on the disk. */
async function start() {
  heard = {} as typeof heard;
  onUpdated = new Set();
  const hear = (name: keyof typeof heard) => ({
    addListener: (listener: Listener) => (heard[name] = listener),
  });
  vi.stubGlobal("chrome", {
    runtime: {
      onInstalled: hear("installed"),
      onStartup: hear("startup"),
      getURL: (path: string) => path,
    },
    action: { onClicked: hear("button") },
    alarms: {
      onAlarm: hear("alarm"),
      create: async (_: string, { delayInMinutes }: { delayInMinutes: number }) =>
        void (alarm = delayInMinutes),
      clear: async () => void (alarm = null),
    },
    contextMenus: {
      onClicked: hear("menu"),
      removeAll: (done: () => void) => done(),
      create: (item: { id: string }) => menu.push(item),
    },
    notifications: {
      onClicked: hear("notification"),
      create: (_: string, { message }: { message: string }) => systemNotes.push(message),
    },
    scripting: {
      executeScript: async (script: {
        target: { tabId: number };
        args?: [Note];
      }): Promise<{ result: unknown }[]> => {
        const { tabId } = script.target;
        if (closed.has(tabId)) throw new Error("Cannot access contents of the page");
        if (!script.args) return [{ result: selection }];
        notes.push({ tabId, note: script.args[0] });
        return [{ result: true }];
      },
    },
    storage: { local: storage(disk, () => diskFull), session: storage({}) },
    tabs: {
      onUpdated: {
        addListener: (listener: Listener) => onUpdated.add(listener),
        removeListener: (listener: Listener) => onUpdated.delete(listener),
      },
      get: async (id: number) => {
        if (!tabs.has(id)) throw new Error("No tab with that id");
        return tabs.get(id);
      },
      create: async ({ url }: { url: string }) => {
        const id = tabs.size + 1;
        tabs.set(id, { id, windowId: 1, url });
        // Mimi sends signed-out people to its sign-in page.
        setTimeout(() => go(id, `${MIMI}/login?next=%2Fsaved`));
        return tabs.get(id);
      },
      update: async (id: number, { url }: { url?: string }) => {
        if (url) setTimeout(() => go(id, url));
        return tabs.get(id);
      },
    },
    windows: { update: async () => {} },
  });
  vi.resetModules();
  await import("../../../extension/background.js");
}

beforeEach(async () => {
  vi.restoreAllMocks();
  tabs = new Map([[PAGE.id, PAGE]]);
  notes = [];
  systemNotes = [];
  menu = [];
  closed = new Set();
  selection = "";
  disk = {};
  diskFull = false;
  alarm = null;
  fetchMock.mockReset().mockImplementation(() => saved());
  vi.stubGlobal("fetch", fetchMock);
  await start();
});

const press = (tab: Partial<Tab> = PAGE) => heard.button(tab);
const choose = (info: object, tab: Tab = PAGE) => heard.menu({ frameId: 0, ...info }, tab);
const ring = () => heard.alarm({ name: "outbox" });
/** Whoever is at the computer has saved with it before. */
const known = () => void (disk.account = ANA);
const later = (ms: number) => vi.spyOn(Date, "now").mockReturnValue(Date.now() + ms);

describe("one click", () => {
  it("saves the page from the button and its shortcut, with nothing left to confirm", async () => {
    await press();
    expect(fetchMock).toHaveBeenCalledOnce();
    const [address, init] = fetchMock.mock.calls[0];
    expect(address).toBe(`${MIMI}/api/library/capture`);
    expect(init).toMatchObject({ method: "POST", credentials: "include" });
    expect(sent()).toEqual([WHAT]);
    expect(states()).toEqual(["saving", "saved"]);
    expect(lastNote().note).toMatchObject({ message: "Saved to Mimi", link: MIMI + HREF });
    expect(tabs.size).toBe(1);
  });

  it("says it's saved before Mimi has answered, and keeps it until then", async () => {
    known();
    let answer!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const pressed = press();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(notes.map(({ note }) => note)).toEqual([
      { state: "saved", message: "Saved to Mimi", link: null, update: false },
    ]);
    expect(disk.outbox).toMatchObject([{ what: WHAT, account: ANA }]);
    expect(alarm).toBe(0.5);

    answer(await saved());
    await pressed;
    // Adds the link, for whoever is still looking.
    expect(notes).toHaveLength(2);
    expect(lastNote().note).toMatchObject({ link: MIMI + HREF, update: true });
    expect([disk.outbox, alarm]).toEqual([[], null]);
  });

  it("only says that it's saving to someone who may be signed out", async () => {
    for (const account of [undefined, null]) {
      disk.account = account;
      await press();
      expect(states()).toEqual(["saving", "saved"]);
      // Now they're known.
      expect(disk.account).toBe(ANA);
      notes = [];
    }
    await press();
    expect(states()).toEqual(["saved", "saved"]);
  });

  it("adds a menu entry for pages, links and words", () => {
    void heard.installed();
    expect(menu.map(({ id }) => id)).toEqual(["page", "link", "words"]);
  });

  it("saves the page or the link that was right-clicked", async () => {
    await choose({ menuItemId: "page", pageUrl: PAGE.url });
    await choose({ menuItemId: "link", linkUrl: "https://example.com/other" });
    expect(sent()).toEqual([WHAT, { url: "https://example.com/other" }]);
  });

  it("saves selected words as they are on the page", async () => {
    selection = "First line\nsee https://example.com";
    await choose({ menuItemId: "words", selectionText: "First line see https://example.com" });
    expect(sent()).toEqual([{ text: selection }]);
  });

  it("saves the words the menu gives when the page doesn't, or says something else", async () => {
    await choose({ menuItemId: "words", selectionText: "In a text field" });
    selection = "Something else";
    await choose({ menuItemId: "words", selectionText: "In a frame" });
    expect(sent()).toEqual([{ text: "In a text field" }, { text: "In a frame" }]);
  });

  it("saves the beginning of words that are too long, and says so", async () => {
    known();
    const selectionText = `${"a".repeat(19_998)}🍵🍵`;
    await choose({ menuItemId: "words", selectionText });
    expect(sent()[0].text).toBe(`${"a".repeat(19_998)}…`);
    const said = "Saved the first 20,000 characters to Mimi";
    expect(notes.map(({ note }) => note.message)).toEqual([said, said]);
  });
});

describe("what's there already", () => {
  it("says so", async () => {
    known();
    fetchMock.mockImplementationOnce(() => saved({ existing: true }));
    await press();
    expect(lastNote().note).toMatchObject({ state: "existing", message: "Already in Mimi" });
    fetchMock.mockImplementationOnce(() => saved({ existing: true, archived: true }));
    await press();
    expect(lastNote().note.message).toBe("Already in Mimi, in your Archive");
  });

  it("asks once when pressed twice, and again later", async () => {
    known();
    await Promise.all([press(), press()]);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(disk.outbox).toEqual([]);
    await press();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("when Mimi doesn't get it", () => {
  const WAITS = "It's kept here, and saved as soon as Mimi's back.";
  const AWAY = `Mimi isn't answering. ${WAITS}`;

  it.each([
    ["there's no connection", noConnection, AWAY],
    ["Mimi has a problem", trouble, `Something went wrong in Mimi. ${WAITS}`],
    [
      "something else answers",
      () => Promise.resolve(new Response("<html>")),
      `Something went wrong in Mimi. ${WAITS}`,
    ],
  ])("says so when %s, and sends it again by itself", async (_, answer, message) => {
    known();
    fetchMock.mockImplementationOnce(answer);
    await press();
    expect(states()).toEqual(["saved", "missed"]);
    expect(lastNote().note).toMatchObject({ message, update: false });
    expect(alarm).toBe(0.5);

    await ring();
    expect(sent()).toEqual([WHAT, { ...WHAT, for: ANA }]);
    // They were told that it waits, so they hear that it arrived.
    expect(systemNotes).toEqual(["Saved to Mimi"]);
    expect([disk.outbox, alarm]).toEqual([[], null]);
  });

  it("doesn't bother them when Mimi is slow once, and says so when it stays slow", async () => {
    known();
    fetchMock.mockImplementationOnce(noAnswer);
    await press();
    await ring();
    expect(states()).toEqual(["saved"]);
    expect(systemNotes).toEqual([]);
    expect(disk.outbox).toEqual([]);

    fetchMock.mockImplementation(noAnswer);
    await press();
    await ring();
    await ring();
    expect(systemNotes).toEqual([AWAY]);
    fetchMock.mockImplementation(() => saved());
    await ring();
    expect(systemNotes).toEqual([AWAY, "Saved to Mimi"]);
  });

  it("says so at once to someone who hasn't heard that it's saved", async () => {
    fetchMock.mockImplementationOnce(noAnswer);
    await press();
    expect(states()).toEqual(["saving", "missed"]);
    await ring();
    // Nobody was known, so it's for whoever is signed in.
    expect(sent()).toEqual([WHAT, WHAT]);
    expect(systemNotes).toEqual(["Saved to Mimi"]);
  });

  it("lets someone go who may be signed out, when Mimi is slow to answer", async () => {
    vi.useFakeTimers();
    try {
      let answer!: (response: Response) => void;
      fetchMock.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const pressed = press();
      await vi.advanceTimersByTimeAsync(2900);
      expect(states()).toEqual(["saving"]);
      await vi.advanceTimersByTimeAsync(200);
      expect(states()).toEqual(["saving", "missed"]);
      expect(lastNote().note.message).toMatch(/^Mimi is busy\. This is kept here/);
      expect(disk.outbox).toMatchObject([{ what: WHAT, account: null }]);
      answer(await saved());
      await pressed;
      expect(lastNote().note).toMatchObject({ state: "saved", link: MIMI + HREF, update: true });
      expect(disk.outbox).toEqual([]);
      disk.account = undefined;

      // And when it never answers, that was enough said.
      notes = [];
      fetchMock.mockReturnValueOnce(
        new Promise((_, no) => setTimeout(() => noAnswer().catch(no), 25e3)),
      );
      const again = press();
      await vi.advanceTimersByTimeAsync(26_000);
      await again;
      expect(states()).toEqual(["saving", "missed"]);
      await ring();
      expect(systemNotes).toEqual(["Saved to Mimi"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("still has it after the browser was closed", async () => {
    known();
    fetchMock.mockImplementation(noConnection);
    await press();
    await choose({ menuItemId: "words", selectionText: "Some words" });
    fetchMock.mockReset().mockImplementation(() => saved());
    await start();
    await heard.startup();
    expect(sent()).toEqual([
      { ...WHAT, for: ANA },
      { text: "Some words", for: ANA },
    ]);
    expect(systemNotes).toEqual(["Saved 2 things to Mimi"]);
  });

  it("tries less and less often, and tells them once", async () => {
    known();
    fetchMock.mockImplementation(noConnection);
    await press();
    const waits = [alarm];
    for (let i = 0; i < 8; i++) {
      await ring();
      waits.push(alarm);
    }
    expect(waits).toEqual([0.5, 1, 2, 4, 8, 16, 32, 60, 60]);
    expect(states()).toEqual(["saved", "missed"]);
    expect(systemNotes).toEqual([]);
  });

  it("tells them once that something waits, however much it is", async () => {
    known();
    fetchMock.mockImplementation(noAnswer);
    const texts = ["One", "Two", "Three"];
    for (const selectionText of texts) await choose({ menuItemId: "words", selectionText });
    for (let i = 0; i < 5; i++) await ring();
    expect(states()).toEqual(["saved", "saved", "saved"]);
    expect(systemNotes).toEqual([AWAY]);

    fetchMock.mockImplementation(signedOut);
    for (let i = 0; i < 5; i++) await ring();
    expect(systemNotes).toEqual([AWAY, "Sign in to Mimi to finish saving."]);

    fetchMock.mockImplementation(() => saved());
    await ring();
    expect(systemNotes.at(-1)).toBe("Saved 3 things to Mimi");
  });

  it("sends the others when only one goes wrong, but not when Mimi is away", async () => {
    known();
    fetchMock.mockImplementation(noConnection);
    const texts = ["One", "Two", "Three"];
    for (const selectionText of texts) await choose({ menuItemId: "words", selectionText });

    fetchMock.mockClear();
    await ring();
    expect(fetchMock).toHaveBeenCalledOnce();

    // What failed last is tried last, so "One" is at the end by now.
    fetchMock.mockReset().mockImplementation((_, init) => {
      return String(init.body).includes("Two") ? trouble() : saved();
    });
    await ring();
    expect(sent().map(({ text }) => text)).toEqual(["Two", "Three", "One"]);
    expect(disk.outbox).toMatchObject([{ what: { text: "Two" } }]);
  });

  it("gives up what keeps going wrong in Mimi, but never because Mimi was away", async () => {
    known();
    fetchMock.mockImplementation(noConnection);
    await press();
    for (let i = 0; i < 40; i++) await ring();
    fetchMock.mockImplementation(trouble);
    for (let i = 0; i < 19; i++) await ring();
    expect(disk.outbox).toHaveLength(1);
    expect(systemNotes).toEqual([]);
    await ring();
    expect([disk.outbox, alarm]).toEqual([[], null]);
    expect(systemNotes).toEqual(["Not saved. Something keeps going wrong in Mimi."]);
  });

  it("forgets after 30 days", async () => {
    known();
    fetchMock.mockImplementation(noConnection);
    await press();
    fetchMock.mockReset();
    later(31 * 24 * 60 * 60 * 1000);
    await ring();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never saves it for someone else who signs in later", async () => {
    known();
    fetchMock.mockImplementation(noConnection);
    await press();

    // Bo is signed in now. Mimi says that Ana's isn't Bo's.
    const mimi = (who: string) =>
      fetchMock.mockReset().mockImplementation((_, init) => {
        const { for: owner } = JSON.parse(String(init.body));
        if (owner && owner !== who) return json({ error: "Someone else.", account: who }, 409);
        return json({ saved: { href: HREF, existing: false, archived: false }, account: who });
      });
    mimi(BO);
    await ring();
    expect(sent()).toEqual([{ ...WHAT, for: ANA }]);
    expect(disk).toMatchObject({ account: BO, outbox: [{ what: WHAT, account: ANA }] });
    // Bo hears nothing of it, and can save the same page.
    expect(systemNotes).toEqual([]);
    await press();
    expect(lastNote().note.state).toBe("saved");
    expect(disk.outbox).toMatchObject([{ what: WHAT, account: ANA }]);

    // Mimi isn't even asked while Bo is known to be here.
    fetchMock.mockClear();
    await ring();
    expect(fetchMock).not.toHaveBeenCalled();

    mimi(ANA);
    await go(2, `${MIMI}/login?notice=signed_out`);
    await go(2, `${MIMI}/home`);
    expect(sent()).toEqual([{ ...WHAT, for: ANA }]);
    expect(disk.outbox).toEqual([]);
    expect(systemNotes).toEqual(["Saved to Mimi"]);
  });

  it("asks once to sign in when their session ended meanwhile, without opening a page", async () => {
    known();
    fetchMock.mockImplementationOnce(noConnection);
    await press();
    fetchMock.mockImplementation(signedOut);
    await ring();
    await ring();
    expect(systemNotes).toEqual(["Sign in to Mimi to finish saving."]);
    expect(tabs.size).toBe(1);
    expect(disk.outbox).toHaveLength(1);

    // Clicking that opens Mimi, which asks them to sign in.
    await heard.notification("save-to-mimi");
    expect(tabs.get(2)?.url).toBe(`${MIMI}/saved`);
    await vi.waitFor(() => expect(tabs.get(2)?.url).toContain("/login"));
    fetchMock.mockImplementation(() => saved());
    await go(2, `${MIMI}/home`);
    expect(systemNotes.at(-1)).toBe("Saved to Mimi");
    expect(disk.outbox).toEqual([]);
  });

  it("promises nothing when the disk is full", async () => {
    known();
    diskFull = true;
    await press();
    expect(states()).toEqual(["saving", "saved"]);
    fetchMock.mockImplementation(noConnection);
    await press();
    expect(lastNote().note).toMatchObject({
      state: "refused",
      message: "Not saved. Mimi isn't answering.",
    });
  });
});

describe("what can't be saved", () => {
  it("says why Mimi refuses it, and doesn't send it again", async () => {
    known();
    fetchMock.mockImplementationOnce(() => json({ error: "That's no good.", account: ANA }, 400));
    await press();
    expect(states()).toEqual(["saved", "refused"]);
    expect(lastNote().note).toMatchObject({ message: "Not saved. That's no good.", update: false });
    expect([disk.outbox, alarm]).toEqual([[], null]);
  });

  it.each([undefined, "chrome://extensions/", "file:///C:/notes.pdf", `${MIMI}/home`, MIMI])(
    "asks nothing for a page that can't be saved: %s",
    async (url) => {
      known();
      await press({ ...PAGE, url });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(states()).toEqual(["refused"]);
    },
  );

  it("knows which addresses Mimi takes, before it says that they're saved", async () => {
    const { canSave } = await import("../../../extension/save.js");
    const addresses = [
      ...["https://example.com/", "http://192.168.0.1/a", "http://[::1]/", "https://a.b/?c=d#e"],
      ...["http://localhost:8080/", "http://intranet/", "https://example.com./", "about:blank"],
      ...["https://name@example.com/", "https://name:secret@example.com/", "ftp://example.com/"],
      ...["chrome://settings/", "file:///C:/notes.pdf", "javascript:alert(1)", "https://"],
      ...[`https://example.com/${"a".repeat(2028)}`, `https://example.com/${"a".repeat(2029)}`],
    ];
    const taken = addresses.filter((url) => parseLink(url).ok);
    expect(addresses.filter(canSave)).toEqual(taken);
    expect(taken).toHaveLength(5);
  });

  it("uses one system notification where it can't write on the page", async () => {
    closed.add(PAGE.id);
    await press();
    await press();
    expect(systemNotes).toEqual(["Saved to Mimi", "Saved to Mimi"]);
  });
});

describe("signed out", () => {
  const LOGIN_TAB = 2;

  it("opens the sign-in page, and saves once they've signed in", async () => {
    fetchMock.mockImplementation(signedOut);
    await press();
    expect(states()).toEqual(["saving", "signed-out"]);
    expect(tabs.get(LOGIN_TAB)?.url).toBe(`${MIMI}/login?next=%2Fsaved`);
    await vi.waitFor(() => expect(states(LOGIN_TAB)).toEqual(["signed-out"]));

    // Still signed out: nothing is lost, and no other tab opens.
    await go(LOGIN_TAB, `${MIMI}/signup`);
    expect(tabs.size).toBe(2);

    fetchMock.mockReset().mockImplementation(() => saved());
    await go(LOGIN_TAB, `${MIMI}/saved`);
    expect(sent()).toEqual([WHAT]);
    expect(tabs.get(LOGIN_TAB)?.url).toBe(MIMI + HREF);
    // Said right away, and again on the page of what was saved.
    const said = notes.filter(({ tabId, note }) => tabId === LOGIN_TAB && note.state === "saved");
    expect(said.map(({ note }) => [note.message, note.link])).toEqual([
      ["Saved to Mimi", MIMI + HREF],
      ["Saved to Mimi", null],
    ]);

    await go(LOGIN_TAB, `${MIMI}/home`);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("corrects itself for someone whose session has ended", async () => {
    known();
    fetchMock.mockImplementation(signedOut);
    await press();
    expect(states()).toEqual(["saved", "signed-out"]);
    expect(lastNote().note.message).toBe("Sign in to Mimi and this will be saved.");
    expect(tabs.size).toBe(2);
    // It waits for them to sign in, not to be sent again.
    expect([disk.outbox, alarm]).toEqual([[], null]);
    await press();
    expect(states().slice(2)).toEqual(["saving", "signed-out"]);
  });

  it("keeps everything that was pressed, once each, with one sign-in page", async () => {
    fetchMock.mockImplementation(signedOut);
    await press();
    await press();
    await choose({ menuItemId: "words", selectionText: "Some words" });
    expect(tabs.size).toBe(2);

    fetchMock.mockReset().mockImplementation(() => saved());
    await go(LOGIN_TAB, `${MIMI}/onboarding?next=%2Fsaved`);
    expect(sent()).toEqual([WHAT, { text: "Some words" }]);
    // Someone who's setting up their profile isn't taken away from it.
    expect(tabs.get(LOGIN_TAB)?.url).toContain("/onboarding");
    expect(lastNote().note.message).toBe("Saved 2 things to Mimi");
  });

  it("sends it again when it doesn't get there after signing in", async () => {
    fetchMock.mockImplementation(signedOut);
    await press();
    fetchMock.mockImplementation(noConnection);
    await go(LOGIN_TAB, `${MIMI}/saved`);
    expect(lastNote().note.state).toBe("missed");
    expect(alarm).toBe(1);
    fetchMock.mockReset().mockImplementation(() => saved());
    await ring();
    expect(sent()).toEqual([WHAT]);
    expect(systemNotes).toEqual(["Saved to Mimi"]);
  });

  it("forgets after an hour", async () => {
    fetchMock.mockImplementation(signedOut);
    await press();
    fetchMock.mockReset().mockImplementation(nothingToSave);
    later(61 * 60 * 1000);
    await go(LOGIN_TAB, `${MIMI}/saved`);
    // Only asks who's signed in now.
    expect(sent()).toEqual([{}]);
  });
});

describe("who's signed in", () => {
  it("is asked once it's installed, with some patience and without saving anything", async () => {
    fetchMock.mockImplementationOnce(noAnswer).mockImplementation(nothingToSave);
    await heard.installed();
    expect(sent()).toEqual([{}, {}]);
    expect(disk).toEqual({ account: ANA });
    await heard.installed();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    delete disk.account;
    fetchMock.mockReset().mockImplementation(noConnection);
    await heard.installed();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(disk).toEqual({});
  });

  it("is asked again after the sign-in page, and on no other page", async () => {
    fetchMock.mockImplementation(nothingToSave);
    known();
    await go(PAGE.id, `${MIMI}/saved`);
    expect(fetchMock).not.toHaveBeenCalled();

    await go(PAGE.id, `${MIMI}/login?notice=signed_out`);
    expect(disk.account).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    await go(PAGE.id, `${MIMI}/home`);
    expect(sent()).toEqual([{}]);
    expect(disk.account).toBe(ANA);

    // Someone who only looks around isn't asked on every page.
    fetchMock.mockReset().mockImplementation(signedOut);
    await go(PAGE.id, `${MIMI}/login`);
    for (const path of ["/", "/explore", "/explore?type=book"]) await go(PAGE.id, MIMI + path);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(disk.account).toBeNull();
  });
});

describe("the manifest", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../../../extension/manifest.json", import.meta.url), "utf8"),
  );

  it("lets the extension reach Mimi, and no other site", async () => {
    const config = await import("../../../extension/config.js");
    expect(manifest.host_permissions).toEqual([`${config.MIMI}/*`]);
  });

  it("asks for nothing that reads other tabs or history", () => {
    expect(manifest.permissions).toEqual([
      ...["activeTab", "alarms", "contextMenus", "notifications", "scripting", "storage"],
    ]);
  });
});
