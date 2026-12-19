import { describe, expect, it } from "vitest";
import { GENERIC_AUTH_ERROR, authErrorMessage } from "./errors";

describe("authErrorMessage", () => {
  it("maps known Supabase codes", () => {
    expect(authErrorMessage({ code: "invalid_credentials" })).toBe(
      "Email or password is incorrect.",
    );
    expect(authErrorMessage({ code: "email_not_confirmed" })).toMatch(/Confirm your email/);
  });

  it("treats HTTP 429 as rate limiting", () => {
    expect(authErrorMessage({ code: "something_new", status: 429 })).toMatch(/Too many attempts/);
  });

  it("never leaks unknown error details", () => {
    expect(authErrorMessage({ code: "unexpected_failure", status: 500 })).toBe(GENERIC_AUTH_ERROR);
    expect(authErrorMessage(null)).toBe(GENERIC_AUTH_ERROR);
  });
});
