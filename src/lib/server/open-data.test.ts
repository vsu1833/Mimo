import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getJson, HOUR } from "./open-data";

const freshCopy = async () => {
  vi.resetModules();
  return (await import("./open-data")).remember;
};

describe("remember", () => {
  beforeEach(() => {
    vi.stubGlobal("keepsakeRemembers", new Map());
  });

  it("asks once, also when a route and a Server Action have a copy of it each", async () => {
    const load = vi.fn(async () => "a photo");
    const route = (await freshCopy())<string>("photos", 10, HOUR);
    const action = (await freshCopy())<string>("photos", 10, HOUR);
    expect(await route("Taj Mahal", load)).toBe("a photo");
    expect(await action("Taj Mahal", load)).toBe("a photo");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("keeps what has another name apart, and forgets failures and the oldest answer", async () => {
    const remember = await freshCopy();
    const photos = remember<string>("photos", 2, HOUR);
    await photos("a", async () => "photo a");
    expect(await remember<string>("towns", 2, HOUR)("a", async () => "town a")).toBe("town a");

    await expect(photos("b", () => Promise.reject(new Error("busy")))).rejects.toThrow("busy");
    expect(await photos("b", async () => "photo b")).toBe("photo b");

    await photos("c", async () => "photo c");
    expect(await photos("a", async () => "asked again")).toBe("asked again");
  });
});

describe("getJson", () => {
  const URL_ASKED = "https://films.example/search";
  const service = vi.fn<(url: string, options: { signal: AbortSignal }) => Promise<Response>>();
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  /** A connection that stands, but nothing ever comes through it. */
  const stuck = (_url: string, { signal }: { signal: AbortSignal }) =>
    new Promise<Response>((_, reject) => {
      if (signal.aborted) return reject(signal.reason);
      signal.addEventListener("abort", () => reject(signal.reason));
    });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", service.mockReset());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("asks once when there's an answer, also when it's no", async () => {
    service.mockResolvedValueOnce(answer(["Dune"])).mockResolvedValueOnce(answer(null));
    expect(await getJson(URL_ASKED)).toEqual(["Dune"]);
    expect(await getJson(URL_ASKED)).toBeNull();
    service.mockResolvedValueOnce(answer("gone", 404));
    await expect(getJson(URL_ASKED)).rejects.toThrow("HTTP 404 from films.example");
    await vi.advanceTimersByTimeAsync(5000);
    expect(service).toHaveBeenCalledTimes(3);
  });

  it("tries a new connection when the first stays silent, and closes that one", async () => {
    service.mockImplementationOnce(stuck).mockResolvedValueOnce(answer(["Dune"]));
    const found = getJson(URL_ASKED);
    await vi.advanceTimersByTimeAsync(1400);
    expect(service).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(await found).toEqual(["Dune"]);
    expect(service).toHaveBeenCalledTimes(2);
    expect(service.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it("still takes the first answer when that comes after all", async () => {
    service
      .mockImplementationOnce(
        () => new Promise((done) => setTimeout(() => done(answer("first")), 2500)),
      )
      .mockImplementationOnce(stuck);
    const found = getJson(URL_ASKED);
    await vi.advanceTimersByTimeAsync(2500);
    expect(await found).toBe("first");
  });

  it("tries again at once when the connection breaks", async () => {
    service.mockRejectedValueOnce(new TypeError("fetch failed"));
    service.mockResolvedValueOnce(answer(["Dune"]));
    expect(await getJson(URL_ASKED)).toEqual(["Dune"]);
  });

  it("gives a busy service a second, once", async () => {
    service.mockImplementation(async () => answer("later", 429));
    const refused = expect(getJson(URL_ASKED)).rejects.toThrow("HTTP 429");
    await vi.advanceTimersByTimeAsync(900);
    expect(service).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    await refused;
    expect(service).toHaveBeenCalledTimes(2);
  });

  it("gives up in time, and says why", async () => {
    vi.useRealTimers();
    service.mockImplementation(stuck);
    await expect(getJson(URL_ASKED, 40)).rejects.toThrow(/timeout/);
  });
});
