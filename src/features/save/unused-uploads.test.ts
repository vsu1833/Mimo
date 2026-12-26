import { describe, expect, it, vi } from "vitest";
import { createDiscarder } from "./unused-uploads";

describe("uploads that came to nothing", () => {
  it("are removed at once, and only once", async () => {
    const remove = vi.fn(async () => {});
    const unused = createDiscarder(remove);
    await unused.discard("a");
    await unused.retry();
    expect(remove.mock.calls).toEqual([["a"]]);
  });

  it("are removed later when the connection that broke them is still gone", async () => {
    let online = false;
    const remove = vi.fn(async () => {
      if (!online) throw new TypeError("Failed to fetch");
    });
    const unused = createDiscarder(remove);
    await expect(unused.discard("a")).resolves.toBeUndefined();
    await unused.discard("b");
    online = true;
    remove.mockClear();
    await unused.retry();
    expect(remove.mock.calls.flat().sort()).toEqual(["a", "b"]);
    remove.mockClear();
    await unused.retry();
    expect(remove).not.toHaveBeenCalled();
  });
});
