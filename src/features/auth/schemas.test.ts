import { describe, expect, it } from "vitest";
import { fieldErrorsFrom, signUpSchema, updatePasswordSchema } from "./schemas";

describe("signUpSchema", () => {
  it("normalizes the email", () => {
    const result = signUpSchema.parse({ email: "  Ava@Example.COM ", password: "salted42butter" });
    expect(result.email).toBe("ava@example.com");
  });

  it.each([
    ["short1", "Use at least 8 characters."],
    ["onlyletters", "Include at least one letter and one number."],
    ["12345678", "Include at least one letter and one number."],
    [`a1${"x".repeat(80)}`, "Use at most 72 characters."],
  ])("rejects weak password %s", (password, message) => {
    const result = signUpSchema.safeParse({ email: "ava@example.com", password });
    expect(result.success).toBe(false);
    expect(result.error && fieldErrorsFrom(result.error).password).toBe(message);
  });

  it("rejects invalid emails", () => {
    const result = signUpSchema.safeParse({ email: "not-an-email", password: "salted42butter" });
    expect(result.error && fieldErrorsFrom(result.error).email).toBe(
      "Enter a valid email address.",
    );
  });
});

describe("updatePasswordSchema", () => {
  it("requires matching passwords", () => {
    const result = updatePasswordSchema.safeParse({
      password: "salted42butter",
      confirmPassword: "salted42butte",
    });
    expect(result.error && fieldErrorsFrom(result.error).confirmPassword).toBe(
      "Passwords don't match.",
    );
  });
});
