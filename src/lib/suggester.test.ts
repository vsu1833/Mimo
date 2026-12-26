import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BusyError, createSuggester } from "./suggester";

/** A service whose answers are given by hand, in any order. */
function service() {
  const asked: {
    query: string;
    signal: AbortSignal;
    show: (items: string[], note?: string | null) => void;
    answer: (items: string[]) => void;
    fail: (error?: unknown) => void;
  }[] = [];
  return {
    asked,
    load: (
      query: string,
      signal: AbortSignal,
      show: (items: string[], note?: string | null) => void,
    ) =>
      new Promise<string[]>((answer, fail) => {
        asked.push({ query, signal, show, answer, fail: (e) => fail(e ?? new Error("down")) });
      }),
  };
}

const make = (load: ReturnType<typeof service>["load"]) =>
  createSuggester<string>({
    load,
    keyOf: (item) => item.toLowerCase(),
    narrow: (query, items) =>
      items.filter((item) => item.toLowerCase().startsWith(query.toLowerCase())),
  });

const settle = () => vi.advanceTimersByTimeAsync(0);
const pause = () => vi.advanceTimersByTimeAsync(300);

describe("suggestions while typing", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("asks once, after a pause, not for every letter", async () => {
    const { asked, load } = service();
    const suggester = make(load);
    for (const text of ["i", "in", "inc", "ince", "incep"]) {
      suggester.type(text);
      await vi.advanceTimersByTimeAsync(80);
    }
    expect(asked).toHaveLength(0);
    expect(suggester.getState().status).toBe("loading");
    await pause();
    expect(asked.map((one) => one.query)).toEqual(["incep"]);
    asked[0].answer(["Inception"]);
    await settle();
    expect(suggester.getState()).toMatchObject({ status: "ready", items: ["Inception"] });
  });

  it("doesn't ask for too little, or again for the same words", async () => {
    const { asked, load } = service();
    const suggester = make(load);
    suggester.type("i");
    await pause();
    expect(suggester.getState().status).toBe("idle");
    suggester.type("in");
    await pause();
    suggester.type("  in ");
    await pause();
    expect(asked).toHaveLength(1);
  });

  it("never lets an older answer replace a newer one", async () => {
    const { asked, load } = service();
    const suggester = make(load);
    suggester.type("bat");
    await pause();
    suggester.type("batman");
    await pause();
    expect(asked[0].signal.aborted).toBe(true);
    asked[1].answer(["Batman"]);
    await settle();
    asked[0].answer(["Battleship"]);
    asked[0].show(["Battleship"]);
    await settle();
    expect(suggester.getState()).toMatchObject({ query: "batman", items: ["Batman"] });
  });

  it("keeps what still fits while the next answer is on its way", async () => {
    const { asked, load } = service();
    const suggester = make(load);
    suggester.type("bat");
    await pause();
    asked[0].answer(["Battleship", "Batman", "batman"]);
    await settle();
    expect(suggester.getState().items).toEqual(["Battleship", "Batman"]);
    suggester.type("batm");
    expect(suggester.getState()).toMatchObject({ status: "loading", items: ["Batman"] });
  });

  it("remembers answers", async () => {
    const { asked, load } = service();
    const suggester = make(load);
    suggester.type("bat");
    await pause();
    asked[0].answer(["Batman"]);
    await settle();
    suggester.type("b");
    expect(suggester.getState().items).toEqual([]);
    suggester.type("Bat");
    expect(suggester.getState()).toMatchObject({ status: "ready", items: ["Batman"] });
    await pause();
    expect(asked).toHaveLength(1);
  });

  it("shows partial answers, and says when it's slow", async () => {
    const { asked, load } = service();
    const suggester = make(load);
    suggester.type("bat");
    await pause();
    asked[0].show(["Batman"]);
    expect(suggester.getState()).toMatchObject({ status: "loading", items: ["Batman"] });
    await vi.advanceTimersByTimeAsync(2600);
    expect(suggester.getState().slow).toBe(true);
    asked[0].answer(["Batman", "Battleship"]);
    await settle();
    expect(suggester.getState()).toMatchObject({ status: "ready", slow: false });
  });

  it("moves nothing while something is being picked", async () => {
    const { asked, load } = service();
    const suggester = make(load);
    const type = async (text: string) => {
      suggester.type(text);
      await pause();
      return asked.at(-1)!;
    };
    const first = await type("bat");
    first.show(["Battleship", "Batgirl"]);
    suggester.hold(true);
    first.show(["Batman", "Battleship", "Batgirl"]);
    expect(suggester.getState().items).toEqual(["Battleship", "Batgirl", "Batman"]);
    first.answer(["Batman", "Battleship", "Batgirl"]);
    await settle();
    expect(suggester.getState().items).toEqual(["Battleship", "Batgirl", "Batman"]);
    // Next time the best comes first.
    suggester.hold(false);
    (await type("batm")).answer(["Batman"]);
    await settle();
    suggester.type("bat");
    expect(suggester.getState().items).toEqual(["Batman", "Battleship", "Batgirl"]);
  });

  it("keeps a note about what's missing, and asks again next time", async () => {
    const { asked, load } = service();
    const suggester = make(load);
    suggester.type("bat");
    await pause();
    asked[0].show(["Batman"], "Still looking for books");
    expect(suggester.getState().note).toBe("Still looking for books");
    asked[0].show(["Batman"], "Books didn't answer");
    asked[0].answer(["Batman"]);
    await settle();
    expect(suggester.getState()).toMatchObject({ status: "ready", note: "Books didn't answer" });
    suggester.type("batm");
    suggester.type("bat");
    await pause();
    expect(asked.at(-1)?.query).toBe("bat");
    asked.at(-1)?.answer(["Batman", "Batman: Year One"]);
    await settle();
    expect(suggester.getState()).toMatchObject({ status: "ready", note: null });
  });

  it("says what went wrong and tries again when asked to", async () => {
    const { asked, load } = service();
    const suggester = make(load);
    suggester.type("bat");
    await pause();
    asked[0].fail(new BusyError("example.org"));
    await settle();
    expect(suggester.getState()).toMatchObject({ status: "failed", problem: "busy", query: "bat" });
    suggester.retry();
    expect(suggester.getState()).toMatchObject({ status: "loading", problem: null });
    asked[1].answer(["Batman"]);
    await settle();
    expect(suggester.getState()).toMatchObject({ status: "ready", items: ["Batman"] });
  });

  it("asks nothing more once cleared", async () => {
    const { asked, load } = service();
    const suggester = make(load);
    suggester.type("bat");
    suggester.clear();
    await pause();
    expect(asked).toHaveLength(0);
    suggester.type("bat");
    await pause();
    suggester.clear();
    asked[0].answer(["Batman"]);
    await settle();
    expect(suggester.getState()).toMatchObject({ status: "idle", items: [] });
  });
});
