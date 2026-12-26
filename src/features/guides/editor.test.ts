import { createElement, type ComponentProps, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { AudienceProvider } from "./components/audience";
import { GuideEditor } from "./components/guide-editor";
import { ProfileGuides } from "./components/profile-guides";
import type { OwnGuide } from "./types";

/** Renders the owner's screens once, as the server does. */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, prefetch: () => {} }) }));
vi.mock("./actions", () => ({}));
vi.mock("./share-actions", () => ({}));
vi.mock("@/features/library/organize-actions", () => ({}));
vi.mock("@/features/publishing/actions", () => ({}));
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

const guide: OwnGuide = {
  id: "g1",
  slug: "cafes-1a2b3c4d",
  title: "Cafés",
  description: "Where I go.",
  kind: "manual",
  visibility: "private",
  revision: 2,
  publishedAt: null,
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-01T10:00:00Z",
  cover: null,
  hasUploadedCover: false,
  coverPublicationId: null,
  previews: [],
  count: 1,
  unavailable: 2,
  sections: [{ id: "s1", title: "Breakfast", description: null }],
  entries: [
    {
      id: "e1",
      sectionId: "s1",
      note: "Go early",
      publicationId: "p1",
      ownTitle: null,
      recommendation: {
        id: "p1",
        type: "place",
        title: "Tide Bakery",
        caption: null,
        description: null,
        rating: null,
        experience: null,
        sourceUrl: null,
        source: null,
        details: {},
        publishedAt: null,
        cover: null,
        author: { username: "mira", displayName: "Mira Sol", avatarUrl: null },
        featuredPosition: null,
        likes: 0,
        comments: 0,
      },
    },
    {
      id: "e2",
      sectionId: null,
      note: null,
      publicationId: "p2",
      ownTitle: "My old post",
      recommendation: null,
    },
    {
      id: "e3",
      sectionId: null,
      note: null,
      publicationId: null,
      ownTitle: null,
      recommendation: null,
    },
  ],
};

const editor = (props: Partial<ComponentProps<typeof GuideEditor>> = {}) =>
  render(
    createElement(GuideEditor, {
      guide,
      source: { name: guide.title, saves: [], hasMore: false },
      author: { username: "ravi", displayName: "Ravi Rao", avatarUrl: null },
      ...props,
    }),
  );

describe("GuideEditor", () => {
  it("shows contents, credit, and what's no longer available", () => {
    const html = editor();
    expect(html).toContain("The collection is private, so only you see this.");
    expect(html).toContain("shared by Mira Sol");
    expect(html).toContain("2 picks can't be shown right now");
    expect(html).toContain("My old post");
    expect(html).toContain("Not shared right now, so others don't see it.");
    expect(html).toContain("Deleted by the person who shared it, so others don't see it.");
    expect(html).toContain('href="/library/collections/g1"');
  });

  it("has the collection's one switch, and nothing else to publish", () => {
    expect(editor()).toContain("Private: only you can see it. Change");
    const open = editor({ guide: { ...guide, visibility: "public" } });
    expect(open).toContain("Public: everyone can see it. Change");
    expect(open).toContain("Others see what's on this page");
    for (const html of [editor(), open]) {
      expect(html).not.toContain("Publish");
      expect(html).not.toContain("Draft");
    }
  });

  it("previews only what others will see", () => {
    const html = editor({ initialMode: "preview" });
    expect(html).toContain("This is what others see once it's public.");
    expect(html).toContain("Tide Bakery");
    expect(html).toContain("Go early");
    expect(html).not.toContain("My old post");
  });
});

describe("the Collections tab of a profile", () => {
  const { id, slug, title, description, previews, cover } = guide;
  const open = {
    ...{ id, slug, title, description, previews, cover },
    author: { username: "ravi", displayName: "Ravi Rao", avatarUrl: null },
    publishedAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T10:00:00Z",
    count: 1,
    likes: 0,
  };
  const tab = (guides: (typeof open)[], own?: boolean) =>
    render(
      createElement(ProfileGuides, { username: "ravi", page: { guides, hasMore: false }, own }),
    );

  it("leads visitors to each one", () => {
    const html = tab([open]);
    expect(html).toContain('href="/collections/cafes-1a2b3c4d"');
    expect(html).toContain("Where I go.");
    expect(html).not.toContain("Manage");
  });

  it("leads its owner to all of theirs, the private ones too", () => {
    expect(tab([open], true)).toContain('href="/library/collections"');
    expect(tab([], true)).toContain("New collection");
  });

  it("tells visitors nothing about private ones when it's empty", () => {
    const html = tab([]);
    expect(html).toContain("No collections yet");
    expect(html).not.toContain("private");
  });
});
