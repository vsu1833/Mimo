import { describe, expect, it } from "vitest";
import {
  moderationRefusal,
  REPORT_DETAILS_MAX,
  reportProblem,
  reportReasonIds,
  RESTRICTED_ACCOUNT,
  restrictionText,
  TARGET_TYPES,
  targetNames,
} from "./types";

describe("reports", () => {
  it("needs a known reason", () => {
    expect(reportProblem(null, "")).toBe("Choose a reason.");
    expect(reportProblem("boring", "")).toBe("Choose a reason.");
    for (const reason of reportReasonIds.filter((id) => id !== "other")) {
      expect(reportProblem(reason, "")).toBeNull();
    }
  });

  it("needs an explanation for something else", () => {
    expect(reportProblem("other", "  ")).toBe("Tell us what's wrong.");
    expect(reportProblem("other", "It's a copy of my page")).toBeNull();
  });

  it("limits the explanation", () => {
    expect(reportProblem("spam", "x".repeat(REPORT_DETAILS_MAX))).toBeNull();
    expect(reportProblem("spam", "x".repeat(REPORT_DETAILS_MAX + 1))).toContain("under");
  });
});

describe("restrictions", () => {
  it("explains a refused publish only when a moderator caused it", () => {
    expect(moderationRefusal({ code: "23514", hint: "moderated" })).toContain("taken this down");
    expect(moderationRefusal({ code: "23514", hint: "restricted" })).toBe(RESTRICTED_ACCOUNT);
    expect(moderationRefusal({ code: "23514", hint: "empty" })).toBeNull();
    expect(moderationRefusal({ code: "23505", hint: "moderated" })).toBeNull();
  });

  it("describes every restriction, and says the library is unaffected", () => {
    for (const type of TARGET_TYPES.filter((type) => type !== "profile")) {
      expect(restrictionText(type, "removed")).toContain(targetNames[type]);
      expect(restrictionText(type, "under_review")).toContain(targetNames[type]);
    }
    expect(restrictionText("profile", "restricted")).toContain("library works as usual");
    expect(restrictionText("profile", "suspended")).toContain("library works as usual");
  });
});
