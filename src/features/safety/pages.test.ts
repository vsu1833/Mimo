import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import {
  Decisions,
  ReportControls,
  ReviewControls,
} from "@/features/moderation/components/decision-panel";
import { ContentPreview, HistoryList } from "@/features/moderation/components/moderation-parts";
import { NotificationsView } from "@/features/notifications/components/notifications-view";
import { toNotification, type NotificationRow } from "@/features/notifications/types";
import { BlockedPeople, BlockedProfile } from "./components/blocked-people";
import { DiscoverySwitch, NotificationSwitches } from "./components/preference-switches";
import { Restrictions } from "./components/restrictions";
import { SafetyMenu } from "./components/safety-menu";
import { DEFAULT_PREFERENCES, type Restriction } from "./types";

/** Renders the notification, safety and moderation screens once, as the server does. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => "/u/bob",
}));
vi.mock("./actions", () => ({}));
vi.mock("@/features/moderation/actions", () => ({}));
vi.mock("@/features/notifications/actions", () => ({}));
vi.mock("@/features/social/actions", () => ({}));
vi.mock("@/lib/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "http://localhost:3001" },
  getSupabaseConfig: () => ({ url: "http://127.0.0.1:54321", publishableKey: "test" }),
}));

const render = (element: ReactElement) =>
  renderToStaticMarkup(createElement(ToastProvider, null, element))
    .replace(/<!-- -->/g, "")
    .replaceAll("&#x27;", "'");

const HOSTILE = '<img src=x onerror="alert(1)">';

describe("notifications page", () => {
  const row = (values: Partial<NotificationRow>) =>
    toNotification({
      id: "n1",
      kind: "comment",
      created_at: "2026-12-23T10:00:00+00:00",
      read_at: null,
      actor_username: "bob",
      actor_display_name: "Bob",
      actor_avatar_path: null,
      publication_id: "p1",
      publication_title: "Café",
      publication_is_own: true,
      comment_id: "c1",
      comment_excerpt: HOSTILE,
      detail: null,
      ...values,
    })!;
  const now = Date.parse("2026-12-23T10:05:00Z");

  it("lists them, with other people's words as text", () => {
    const html = render(
      createElement(NotificationsView, {
        initial: { notifications: [row({})], next: null, unread: 1, now },
      }),
    );
    expect(html).toContain('href="/p/p1#comment-c1"');
    expect(html).toContain("@bob");
    expect(html).toContain("5 min ago");
    expect(html).toContain("1 unread");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x");
  });

  it("says so when there's nothing", () => {
    const initial = { notifications: [], next: null, unread: 0, now };
    expect(render(createElement(NotificationsView, { initial }))).toContain("all caught up");
  });
});

describe("safety settings", () => {
  const person = {
    username: "bob",
    displayName: HOSTILE,
    avatarUrl: null,
    blockedAt: "2026-12-01T00:00:00Z",
  };
  const restriction: Restriction = {
    type: "map",
    id: "m1",
    level: "removed",
    reason: "spam",
    message: HOSTILE,
    label: "Goa",
    createdAt: "2026-12-01T00:00:00Z",
    review: "available",
  };

  it("shows blocked people and what blocking means", () => {
    const html = render(createElement(BlockedPeople, { people: [person] }));
    expect(html).toContain("Unblock");
    expect(html).not.toContain("<img src=x");
    expect(render(createElement(BlockedPeople, { people: [] }))).toContain("blocked anyone");
    expect(render(createElement(BlockedProfile, { person }))).toContain("You blocked @bob");
  });

  it("shows switches as they are", () => {
    const preferences = { ...DEFAULT_PREFERENCES, notifyLikes: false };
    const html = render(createElement(NotificationSwitches, { preferences }));
    expect(html.match(/aria-checked="true"/g)).toHaveLength(2);
    expect(html.match(/aria-checked="false"/g)).toHaveLength(1);
    expect(render(createElement(DiscoverySwitch, { preferences }))).toContain('role="switch"');
  });

  it("explains restrictions and offers one review", () => {
    const html = render(createElement(Restrictions, { restrictions: [restriction] }));
    expect(html).toContain("took this map down");
    expect(html).toContain("Ask for a review");
    expect(html).not.toContain("<img src=x");
    const asked = { ...restriction, review: "pending" as const };
    const after = render(createElement(Restrictions, { restrictions: [asked] }));
    expect(after).toContain("Review requested");
    expect(after).not.toContain("Ask for a review");
  });

  it("labels the menu for whoever it's about", () => {
    const html = render(
      createElement(SafetyMenu, {
        target: { type: "profile", id: "u1", name: "Bob" },
        person,
        signedIn: false,
      }),
    );
    expect(html).toContain('aria-label="More about Bob"');
  });
});

describe("moderation screens", () => {
  it("offers only decisions that apply", () => {
    const target = { type: "comment", id: "c1", name: "Rude", state: "visible" } as const;
    const html = render(createElement(Decisions, { target, reason: "hate", reportId: "r1" }));
    expect(html).toContain("Remove from public view");
    expect(html).not.toContain("Put it back");
    const review = createElement(ReviewControls, {
      target: { ...target, state: "removed" },
      reason: "hate",
    });
    expect(render(review)).toContain("Put it back");
    expect(render(review)).toContain("Keep the decision");
  });

  it("matches a report's buttons to its status", () => {
    const controls = (status: "pending" | "resolved") =>
      render(createElement(ReportControls, { id: "r1", status }));
    expect(controls("pending")).toContain("Start review");
    expect(controls("resolved")).toContain("Reopen");
    expect(controls("resolved")).not.toContain("Dismiss");
  });

  it("shows reported content as text, without linking to its address", () => {
    const html = render(
      createElement(ContentPreview, {
        type: "recommendation",
        id: "p1",
        linked: true,
        content: {
          label: HOSTILE,
          caption: "Nice",
          url: "https://bad.example/x",
          author_username: "bob",
          author_name: "Bob",
        },
      }),
    );
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("https://bad.example/x");
    expect(html).not.toContain('href="https://bad.example');
    expect(html).toContain('href="/p/p1"');
  });

  it("reads the audit trail back in words", () => {
    const html = render(
      createElement(HistoryList, {
        showTarget: true,
        empty: "",
        entries: [
          {
            id: 1,
            action: "removed",
            type: "map",
            label: "Goa",
            administrator: "mo",
            reason: "spam",
            note: HOSTILE,
            from: "published",
            to: "removed",
            reportId: "r1",
            createdAt: "2026-12-23T10:00:00Z",
          },
        ],
      }),
    );
    expect(html).toContain("@mo");
    expect(html).toContain("(Public → Removed)");
    expect(html).toContain("Reason: Spam");
    expect(html).not.toContain("<img src=x");
  });
});
