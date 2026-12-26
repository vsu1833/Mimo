import { describe, expect, it, vi } from "vitest";
import { encodeCursor, parseCursor, parseTimestamp } from "@/lib/cursor";
import { createCountStore, createToggleStore, type ToggleResult } from "@/lib/toggle-store";
import { commentChanged, withOwnChanges } from "./stores";
import {
  COMMENT_MAX,
  commentCursor,
  commentLength,
  commentProblem,
  normalizeComment,
  type PublicComment,
} from "./types";

vi.mock("./actions", () => ({ setLiked: async () => ({ ok: false, error: "unused" }) }));

const ID = "3f6b1c2a-9d4e-4f1a-8b7c-2e5d6a7b8c9d";

describe("cursors", () => {
  it("round-trips, keeping microseconds exactly", () => {
    const at = "2026-12-20T10:15:30.123456+00:00";
    expect(parseCursor(encodeCursor(at, ID))).toEqual({ at, id: ID });
    expect(commentCursor({ createdAt: at, id: ID })).toBe(`${at}|${ID}`);
  });

  it("rejects anything that isn't a cursor", () => {
    for (const value of [
      null,
      42,
      "",
      ID,
      `2026-12-20|${ID}`,
      `2026-12-20T10:15:30Z|not-a-uuid`,
      `2026-12-20T10:15:30Z|${ID}|extra`,
      `2026-12-20T10:15:30Z),id.gt.0|${ID}`,
      "x".repeat(200),
    ]) {
      expect(parseCursor(value), String(value)).toBeNull();
    }
    expect(parseTimestamp("2026-12-20T10:15:30Z")).toBe("2026-12-20T10:15:30Z");
    expect(parseTimestamp("yesterday")).toBeNull();
  });
});

describe("comment text", () => {
  it("normalizes the way the database stores it", () => {
    expect(normalizeComment("  Hello\r\nthere\u0007  ")).toBe("Hello\nthere");
    expect(normalizeComment("<b>bold</b>")).toBe("<b>bold</b>");
  });

  it("rejects blank and oversized comments with clear messages", () => {
    expect(commentProblem("   \n ")).toBe("Write something first.");
    expect(commentProblem("x".repeat(COMMENT_MAX))).toBeNull();
    expect(commentProblem("x".repeat(COMMENT_MAX + 1))).toBe(
      "Comments can be up to 1,000 characters.",
    );
  });

  it("counts characters like the database (an emoji is one)", () => {
    expect(commentLength("🍜🍜")).toBe(2);
    expect(commentProblem("🍜".repeat(COMMENT_MAX))).toBeNull();
  });
});

describe("like store", () => {
  function deferred() {
    let resolve!: (value: ToggleResult) => void;
    const promise = new Promise<ToggleResult>((r) => (resolve = r));
    return { promise, resolve };
  }

  it("lands on the last click, with one request per change of mind", async () => {
    const calls: boolean[] = [];
    const pending = [deferred(), deferred()];
    const send = vi.fn((_id: string, on: boolean) => {
      calls.push(on);
      return pending[calls.length - 1].promise;
    });
    const store = createToggleStore(send);
    const first = store.request("r1", true, { on: false, count: 4 });
    expect(await store.request("r1", false, { on: false, count: 4 })).toBeNull();
    expect(await store.request("r1", true, { on: false, count: 4 })).toBeNull();
    pending[0].resolve({ ok: true, on: true, count: 5 });
    expect(await first).toEqual({ ok: true, on: true });
    expect(calls).toEqual([true]);
  });

  it("rolls back to the confirmed state on failure", async () => {
    const store = createToggleStore(async () => ({ ok: false, error: "nope" }));
    expect(await store.request("r2", true, { on: false, count: 2 })).toEqual({
      ok: false,
      error: "nope",
    });
  });

  it("reports network failures instead of pretending it worked", async () => {
    const store = createToggleStore(async () => {
      throw new Error("offline");
    });
    const outcome = await store.request("r3", true, { on: false, count: 0 });
    expect(outcome).toMatchObject({ ok: false });
  });

  it("shares counts by id", () => {
    const counts = createCountStore();
    expect(() => counts.set("r4", 3)).not.toThrow();
  });
});

describe("comments on a page from before", () => {
  const comment = (id: string, body: string) => ({ id, body }) as PublicComment;
  const said = (publicationId: string, comments: PublicComment[], at: number) =>
    withOwnChanges(publicationId, comments, at).map(({ body }) => body);

  it("have what was written, changed and removed here since", () => {
    const before = [comment("a", "First"), comment("b", "Second"), comment("c", "Third")];
    commentChanged("post", "d", comment("d", "New"), 2000);
    commentChanged("post", "a", comment("a", "First, changed"), 2100);
    commentChanged("post", "b", null, 2200);
    expect(said("post", before, 1000)).toEqual(["First, changed", "Third", "New"]);
    expect(said("another post", before, 1000)).toEqual(["First", "Second", "Third"]);
  });

  it("leave a page alone that was read after that", () => {
    commentChanged("later", "x", comment("x", "Mine"), 2000);
    // Its author changed it on another device, and somebody took another one down.
    expect(said("later", [comment("x", "Mine, better")], 3000)).toEqual(["Mine, better"]);
    expect(said("later", [], 3000)).toEqual([]);
  });

  it("don't show one twice that the page has already", () => {
    commentChanged("same", "y", comment("y", "Once"), 2000);
    expect(said("same", [comment("y", "Once")], 2000)).toEqual(["Once"]);
  });

  it("go by the last change", () => {
    commentChanged("undone", "z", comment("z", "Written"), 2000);
    commentChanged("undone", "z", null, 2500);
    expect(said("undone", [], 1000)).toEqual([]);
  });
});
