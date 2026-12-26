import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import type { PublicRecommendation } from "@/features/publishing/types";
import { ManageMaps } from "./components/manage-maps";
import { MapEditor } from "./components/map-editor";
import { MapView } from "./components/map-view";
import { SavedMaps } from "./components/saved-maps";
import type { MapSummary, OwnMap, PublicMap } from "./types";

/** Renders the map screens once, as the server does (the map itself is client-only). */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => "/maps",
}));
vi.mock("./actions", () => ({}));
vi.mock("@/features/guides/actions", () => ({}));
vi.mock("@/features/publishing/actions", () => ({}));
vi.mock("@/features/publishing/location-actions", () => ({}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "http://localhost:3001" },
  getSupabaseConfig: () => ({ url: "http://127.0.0.1:54321", publishableKey: "test" }),
}));

const render = (element: ReactElement) =>
  renderToStaticMarkup(createElement(ToastProvider, null, element));
/** What a person would read, without React's comment markers. */
const read = (html: string) => html.replace(/<!-- -->/g, "").replaceAll("&#x27;", "'");

const place = (id: string, title: string, username: string): PublicRecommendation =>
  ({
    id,
    type: "place",
    title,
    caption: null,
    description: null,
    rating: null,
    sourceUrl: null,
    source: null,
    details: { place_category: "Café", city: "Panaji" },
    publishedAt: "2026-12-01T00:00:00Z",
    author: { username, displayName: username.toUpperCase(), avatarUrl: null },
    cover: null,
    likeCount: 0,
    commentCount: 0,
  }) as unknown as PublicRecommendation;

const summary: MapSummary = {
  id: "m1",
  slug: "cafes-1a2b3c4d",
  title: "Best cafés in Goa",
  description: "Slow mornings",
  category: "food",
  destination: "Goa, India",
  author: { username: "ava", displayName: "Ava", avatarUrl: null },
  publishedAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  cover: null,
  previews: [],
  count: 2,
  pinned: 1,
  saves: 0,
};
const contents = {
  sections: [{ id: "s1", title: "By the sea", description: null }],
  entries: [
    { id: "e1", sectionId: null, note: "Go early", recommendation: place("p1", "Aurora", "ava") },
    { id: "e2", sectionId: "s1", note: null, recommendation: place("p2", "Shack", "ben") },
  ],
  locations: { p1: { lat: 15.49, lng: 73.81 } },
};
const map: PublicMap = { ...summary, ...contents };

describe("a public map's page", () => {
  it("lists every place with credit, and says which isn't pinned", () => {
    const html = read(render(createElement(MapView, { map })));
    for (const text of [
      "Best cafés in Goa",
      "Goa, India",
      "Food and Cafés",
      "Go early",
      "By the sea",
      "Shared by",
      "2 places, 1 on the map",
      "1 place in the list isn't pinned",
    ]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('href="/p/p1"');
    expect(html).toContain('href="/p/p2"');
    expect(html).toContain('href="/u/ben"');
    expect(html).toContain("Map of Best cafés in Goa");
    expect(html).not.toContain("Share its location");
  });

  it("offers sharing to the person who recommended the place, not the map's author", () => {
    expect(render(createElement(MapView, { map, viewer: "ben" }))).toContain("Share its location");
    expect(render(createElement(MapView, { map, viewer: "ava" }))).not.toContain(
      "Share its location",
    );
  });

  it("works with no locations, and with nothing available", () => {
    const listed = read(render(createElement(MapView, { map: { ...map, locations: {} } })));
    expect(listed).toContain("there are no pins");
    expect(listed).not.toContain("Map of Best cafés");
    const empty = render(createElement(MapView, { map: { ...map, entries: [] } }));
    expect(empty).toContain("No place on this map is available right now.");
  });

  it("claims nothing about routes, distance or time", () => {
    const html = render(createElement(MapView, { map }));
    expect(html).not.toMatch(/route|directions|minutes|\bkm\b|distance/i);
  });
});

const own: OwnMap = {
  ...summary,
  ...contents,
  status: "unpublished",
  publishedAt: null,
  updatedAt: "2026-12-01T00:00:00Z",
  createdAt: "2026-12-01T00:00:00Z",
  revision: 3,
  hasUploadedCover: false,
  coverPublicationId: null,
  unavailable: 1,
  entries: [
    ...contents.entries.map((entry) => ({
      ...entry,
      publicationId: entry.recommendation.id,
      ownTitle: null,
    })),
    {
      id: "e3",
      sectionId: null,
      note: null,
      publicationId: "p3",
      recommendation: null,
      ownTitle: null,
    },
  ],
};

describe("the owner's screens", () => {
  const editor = (props: Partial<Parameters<typeof MapEditor>[0]> = {}) =>
    read(
      render(
        createElement(MapEditor, {
          map: own,
          source: { saves: [], locations: {} },
          author: summary.author,
          ...props,
        }),
      ),
    );

  it("editor shows groups, order controls, and what can't be pinned", () => {
    const html = editor();
    for (const text of [
      ">Best cafés in Goa</textarea>",
      'value="Goa, India"',
      ">By the sea</textarea>",
      "Move Aurora",
      "On the map",
      "only BEN can share its location",
      "1 place is no longer shared publicly",
      "Publish…",
    ]) {
      expect(html).toContain(text);
    }
    // Sharing is offered for Ava's own place only.
    expect(html.match(/ for (Aurora|Shack)<\/span><\/button>/g)).toEqual([
      " for Aurora</span></button>",
    ]);
  });

  it("previews the public page before publishing", () => {
    const html = editor({ initialMode: "preview" });
    expect(html).toContain("Publish now");
    expect(html).toContain("2 places, 1 on the map");
    expect(html).not.toContain('href="/p/p1"');
  });

  it("lists drafts and published maps", () => {
    const html = render(
      createElement(ManageMaps, {
        maps: [own, { ...own, id: "m2", title: "Beaches", status: "published" }],
      }),
    );
    expect(html).toContain("Drafts (1)");
    expect(html).toContain("Beaches");
    expect(render(createElement(ManageMaps, { maps: [] }))).toContain("No maps yet");
  });

  it("saved maps say when one isn't available, without saying which", () => {
    const html = read(
      render(
        createElement(SavedMaps, {
          initial: {
            saved: [
              { id: "m1", map: summary },
              { id: "m9", map: null },
            ],
            hasMore: false,
            nextOffset: 2,
          },
        }),
      ),
    );
    expect(html).toContain("Best cafés in Goa");
    expect(html).toContain("This map isn't available");
  });
});
