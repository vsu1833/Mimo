import { beforeEach, describe, expect, it, vi } from "vitest";
import { readDetails } from "@/features/lookup/browser";
import { readFound, type Found } from "./read-found";

vi.mock("@/features/lookup/browser", () => ({ readDetails: vi.fn() }));
const source = vi.mocked(readDetails);

const film = (ref: string): Found => ({
  key: `movie:${ref}`,
  type: "movie",
  title: "Amelie",
  subtitle: null,
  imageUrl: null,
  found: { ref, title: "Amelie", subtitle: null, imageUrl: null },
});
const details = {
  title: "Le Fabuleux Destin d'Amélie Poulain",
  description: "A waitress in Paris.",
  details: { year: "2001" },
  imageUrl: null,
  url: "https://en.wikipedia.org/wiki/Amelie",
  source: "Wikipedia",
};

describe("reading what was found", () => {
  beforeEach(() => void source.mockReset());

  it("asks once, however often it's looked at, and keeps the name it was chosen by", async () => {
    source.mockResolvedValue(details);
    const [first, second] = await Promise.all([readFound(film("1")), readFound(film("1"))]);
    expect(first).toEqual({ ...details, title: "Amelie" });
    expect(second).toBe(first);
    expect(source).toHaveBeenCalledTimes(1);
  });

  it("asks again after it didn't work", async () => {
    source.mockRejectedValueOnce(new Error("no answer")).mockResolvedValueOnce(details);
    await expect(readFound(film("2"))).rejects.toThrow("no answer");
    expect(await readFound(film("2"))).toMatchObject({ details: { year: "2001" } });
  });
});
