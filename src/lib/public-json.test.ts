import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { directOrServer, publicJson } from "./public-json";
import { BusyError } from "./suggester";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const signal = new AbortController().signal;
let asked = 0;
/** Each question is to a service of its own, unless it's named. */
const ask = (direct: () => Promise<string>, on = signal, service = `service ${++asked}`) =>
  directOrServer<string, { from: string }>({
    service,
    signal: on,
    direct,
    path: "/api/ask",
    body: { q: "x" },
    pick: ({ from }) => from,
  });

describe("asking a public service", () => {
  const server = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal(
      "fetch",
      server.mockReset().mockImplementation(async () => json({ from: "us" })),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("sends no cookies or page address, and says when it's asked too often", async () => {
    await publicJson(signal)("https://en.wikipedia.org/w/api.php?q=1");
    const [url, options] = server.mock.calls[0];
    expect(String(url)).toBe("https://en.wikipedia.org/w/api.php?q=1&origin=*");
    expect(options).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
    server.mockImplementation(async () => json({}, 429));
    await expect(publicJson(signal)("https://api.tvmaze.com/x")).rejects.toThrow(BusyError);
  });

  it("leaves our server out of it when the service answers", async () => {
    expect(await ask(async () => "them")).toBe("them");
    expect(server).not.toHaveBeenCalled();
  });

  it("asks our server when the service is blocked or busy, but not for other errors", async () => {
    expect(await ask(() => Promise.reject(new TypeError("blocked")))).toBe("us");
    expect(await ask(() => Promise.reject(new BusyError("x")))).toBe("us");
    await expect(ask(() => Promise.reject(new Error("HTTP 404")))).rejects.toThrow("HTTP 404");
    expect(server).toHaveBeenCalledTimes(2);
  });

  it("asks our server too when the service takes long, and takes the first answer", async () => {
    vi.useFakeTimers();
    const slow = (ms: number) => () =>
      new Promise<string>((done) => setTimeout(() => done("them"), ms));
    const late = ask(slow(60_000));
    await vi.advanceTimersByTimeAsync(1400);
    expect(server).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(await late).toBe("us");

    server.mockImplementation(() => new Promise(() => {}));
    const direct = ask(slow(5000));
    await vi.advanceTimersByTimeAsync(5000);
    expect(await direct).toBe("them");
  });

  it("doesn't wait long again for a service that didn't answer", async () => {
    vi.useFakeTimers();
    const silent = () => new Promise<string>(() => {});
    const first = ask(silent, signal, "maps");
    await vi.advanceTimersByTimeAsync(1500);
    expect(await first).toBe("us");
    const second = ask(silent, signal, "maps");
    await vi.advanceTimersByTimeAsync(700);
    expect(server).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(await second).toBe("us");
    // It answers again, so it gets its time back.
    expect(await ask(async () => "them", signal, "maps")).toBe("them");
    server.mockClear();
    void ask(silent, signal, "maps");
    await vi.advanceTimersByTimeAsync(1400);
    expect(server).not.toHaveBeenCalled();
  });

  it("says why the service failed when our server can't help either", async () => {
    server.mockImplementation(async () => json({}, 500));
    await expect(ask(() => Promise.reject(new BusyError("x")))).rejects.toThrow(BusyError);
  });

  it("stops when it's no longer wanted", async () => {
    const stopped = new AbortController();
    stopped.abort();
    await expect(
      ask(() => Promise.reject(new DOMException("stop", "AbortError")), stopped.signal),
    ).rejects.toThrow("stop");
    expect(server).not.toHaveBeenCalled();
  });
});
