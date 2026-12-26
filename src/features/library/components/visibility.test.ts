import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { AskToShow } from "@/features/guides/components/ask-to-show";
import { AudienceProvider, toQuestions } from "@/features/guides/components/audience";
import type { NotShown, ShareThing } from "@/features/guides/types";
import type { CollectionSummary } from "@/features/library/data";
import { CollectionForm } from "./collection-form";
import { CollectionTile } from "./collection-tile";
import { SeenByOthers, VisibilityControl } from "./visibility-control";

/** Renders what a collection's owner sees of its one switch, as the server does. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, prefetch: () => {} }),
  usePathname: () => "/library/collections",
}));
vi.mock("@/features/library/organize-actions", () => ({}));
vi.mock("@/features/guides/share-actions", () => ({}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "http://localhost:3001" },
  getSupabaseConfig: () => ({ url: "http://127.0.0.1:54321", publishableKey: "test" }),
}));

/** What a person would read, without React's comment markers. */
const render = (element: ReactElement) =>
  renderToStaticMarkup(
    createElement(ToastProvider, null, createElement(AudienceProvider, null, element)),
  )
    .replace(/<!-- -->/g, "")
    .replaceAll("&#x27;", "'");

const collection: CollectionSummary = {
  id: "c1",
  name: "Weekend reads",
  description: null,
  kind: "manual",
  rules: null,
  visibility: "public",
  slug: "weekend-reads-1a2b3c4d",
  cover: null,
  coverItemId: null,
  hasUploadedCover: false,
  images: [],
  itemCount: 5,
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-01T10:00:00Z",
};
const closed = { ...collection, visibility: "private" as const };

describe("a collection's card", () => {
  it("says who can see it", () => {
    expect(render(createElement(CollectionTile, { collection }))).toContain(
      'title="Public: everyone can see it"',
    );
    const html = render(createElement(CollectionTile, { collection: closed }));
    expect(html).toContain('title="Private: only you can see it"');
    expect(html).not.toContain("Public");
  });
});

describe("the switch on its page", () => {
  it("says how it is and that it can be changed", () => {
    expect(render(createElement(VisibilityControl, { collection }))).toContain(
      "Public: everyone can see it. Change",
    );
    expect(render(createElement(VisibilityControl, { collection: closed }))).toContain(
      "Private: only you can see it. Change",
    );
  });

  it("says how much of it others see", () => {
    const says = (seen: number, change: Partial<CollectionSummary> = {}) =>
      render(
        createElement(SeenByOthers, { collection: { ...collection, ...change }, seen }),
      ).replace(/<[^>]*>/g, "");
    expect(says(0)).toContain("Others don't see anything in it yet.");
    expect(says(3)).toContain("Others see 3 of 5 things.");
    expect(says(5)).toContain("Others see everything in it.");
    expect(says(2, { kind: "smart" })).toContain("Others see 2 things in it.");
    expect(says(0, { itemCount: 0 })).toBe("");
  });
});

describe("the form", () => {
  const chosen = (html: string) =>
    [...html.matchAll(/<button[^>]*aria-(?:checked|pressed)="true"[^>]*>(.*?)<\/button>/g)].map(
      ([, inside]) => inside.replace(/<[^>]*>/g, ""),
    );

  it("starts a new collection as public, and says what that means", () => {
    const html = render(createElement(CollectionForm, { onClose: () => {} }));
    expect(chosen(html)).toContain("Public");
    expect(html).toContain("Anyone can open it, and it's on your profile.");
    expect(html).toContain("Private things you put in it stay private until you say otherwise.");
  });

  it("shows how an existing one is", () => {
    const html = render(createElement(CollectionForm, { collection: closed, onClose: () => {} }));
    expect(chosen(html)).toContain("Private");
    expect(chosen(html)).not.toContain("Public");
    expect(html).toContain("Only you can see it.");
  });
});

describe("the question about something private", () => {
  const thing = (n: number, change: Partial<ShareThing> = {}): ShareThing => ({
    itemId: `i${n}`,
    title: `Thing ${n}`,
    type: "website",
    image: null,
    line: null,
    own: null,
    posted: false,
    shared: false,
    ...change,
  });
  const put = (id: string, ...things: ShareThing[]): NotShown => ({
    collection: { id, name: `Collection ${id}` },
    things,
  });
  const ask = (...about: NotShown[]) =>
    render(createElement(AskToShow, { about, onClose: () => {} }));

  it("says what others would see, and what stays private", () => {
    const html = ask(put("a", thing(1)));
    expect(html).toContain("Show “Thing 1” in Collection a?");
    expect(html).toContain("this is private");
    expect(html).toContain("Your rating, review and notes stay private.");
    expect(html).toContain("Keep it private");
    expect(html).toContain("Show it");
  });

  it("warns that a note would be read whole, and a file shown", () => {
    expect(ask(put("a", thing(1, { own: "note" })))).toContain("others would read all of it");
    expect(ask(put("a", thing(1, { own: "file" })))).toContain("its name and picture");
  });

  it("lists several, with their own notes and files left unticked", () => {
    const html = ask(put("a", thing(1), thing(2), thing(3, { own: "note" })));
    expect(html).toContain("Show these in Collection a?");
    expect(html.match(/checked=""/g)).toHaveLength(2);
    expect(html).toContain("Show 2 things");
  });

  it("is asked once for one thing, and once for each collection otherwise", () => {
    const [a, b] = [put("a", thing(1)), put("b", thing(1))];
    expect(toQuestions([a, undefined, b])).toEqual([[a, b]]);
    expect(ask(a, b)).toContain("Show “Thing 1” in these collections?");
    const c = put("c", thing(2));
    expect(toQuestions([a, c])).toEqual([[a], [c]]);
    const two = put("a", thing(1), thing(2));
    expect(toQuestions([two])).toEqual([[two]]);
    expect(toQuestions([undefined, put("a")])).toEqual([]);
  });
});
