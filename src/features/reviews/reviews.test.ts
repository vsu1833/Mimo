import { describe, expect, it } from "vitest";
import {
  experienceOf,
  ITEM_STATUSES,
  LIBRARY_TYPES,
  statusesFor,
  statusLabel,
} from "@/features/library/item-types";
import {
  NO_TAKE,
  REVIEW_MAX,
  reviewSchema,
  saveReviewSchema,
  settledTake,
  takeSchema,
  type Take,
} from "./schema";
import { TAKE_WORDS, whatOthersSee } from "./words";

const watched: Take = {
  status: "completed",
  completedOn: "2026-12-20",
  rating: 9,
  review: "The visuals, the music, the story.",
  share: true,
};

describe("what someone says about something", () => {
  it("is trimmed, and nothing when there's nothing in it", () => {
    expect(reviewSchema.parse("  Beautiful.\u0000 ")).toBe("Beautiful.");
    expect(reviewSchema.parse(" \n ")).toBeNull();
    expect(reviewSchema.safeParse("x".repeat(REVIEW_MAX + 1)).success).toBe(false);
  });

  it("isn't shared unless that's said", () => {
    expect(NO_TAKE.share).toBe(false);
    expect(saveReviewSchema.safeParse({ review: "Good" }).success).toBe(false);
    expect(takeSchema.safeParse({ ...watched, share: undefined }).success).toBe(false);
    expect(takeSchema.safeParse({ ...watched, public: true }).success).toBe(false);
  });

  it("counts from 1 to 10", () => {
    expect(takeSchema.parse(watched).rating).toBe(9);
    for (const rating of [0, 11, 7.5]) {
      expect(takeSchema.safeParse({ ...watched, rating }).success, String(rating)).toBe(false);
    }
  });

  it("is left out, and not shared, once it's back on the list of things to see", () => {
    expect(settledTake({ ...watched, status: "saved" })).toEqual(NO_TAKE);
    expect(settledTake(watched)).toEqual(watched);
    // A day only belongs to something that's done.
    expect(settledTake({ ...watched, status: "in_progress" }).completedOn).toBeNull();
  });
});

describe("the steps of each kind", () => {
  const steps = (type: (typeof LIBRARY_TYPES)[number]) =>
    statusesFor(type).map((status) => statusLabel(type, status));

  it("follow how people go through it", () => {
    expect(steps("movie")).toEqual(["Want to watch", "Watched"]);
    expect(steps("tv_show")).toEqual(["Want to watch", "Watching", "Finished", "Dropped"]);
    expect(steps("book")).toEqual(["Want to read", "Reading", "Finished", "Dropped"]);
    expect(steps("game")).toEqual(["Want to play", "Playing", "Finished", "Dropped"]);
    expect(steps("place")).toEqual(["Want to visit", "Visited"]);
    expect(steps("recipe")).toEqual(["Want to try", "Cooked"]);
  });

  it("still show a step from before that isn't offered any more", () => {
    expect(statusesFor("movie", "in_progress")).toContain("in_progress");
    expect(statusesFor("movie")).not.toContain("in_progress");
  });
});

describe("what others are told", () => {
  it("is all of it, in one sentence", () => {
    expect(whatOthersSee("movie", { status: "completed", rating: 9, review: true })).toBe(
      "Everyone sees your review, your rating (9/10) and that you watched it, with its name and picture.",
    );
    expect(whatOthersSee("book", { status: "in_progress", rating: null, review: true })).toBe(
      "Everyone sees your review and that you’re reading it, with its name and picture.",
    );
    expect(whatOthersSee("place", { status: "saved", rating: 8, review: false })).toBe(
      "Everyone sees your rating (8/10), with its name and picture.",
    );
  });

  it("names a quote as what it is", () => {
    expect(whatOthersSee("quote", { status: "saved", rating: null, review: true })).toBe(
      "Everyone sees your review, with the quote itself.",
    );
  });

  it("is nothing while there's nothing to share", () => {
    expect(whatOthersSee("movie", { status: "completed", rating: null, review: false })).toBeNull();
  });

  it("respects what was chosen for a post there is already", () => {
    expect(
      whatOthersSee(
        "game",
        { status: "completed", rating: 7, review: true },
        { rating: false, experience: false },
      ),
    ).toBe("Everyone sees your review, with its name and picture.");
  });

  it("has words for everything a post can say", () => {
    for (const type of LIBRARY_TYPES) {
      for (const status of ITEM_STATUSES) {
        const experience = experienceOf(type, status);
        if (experience) expect(TAKE_WORDS[type].did[experience], `${type} ${status}`).toBeTruthy();
      }
    }
  });
});
