import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AppError, toAppError } from "./errors";

describe("toAppError", () => {
  it("passes AppError through unchanged", () => {
    const error = new AppError("NOT_FOUND", "Missing");
    expect(toAppError(error)).toBe(error);
    expect(error.status).toBe(404);
  });

  it("maps Zod errors to a 422 with field details", () => {
    const result = z.object({ title: z.string() }).safeParse({});
    const error = toAppError(result.error);
    expect(error.code).toBe("VALIDATION_FAILED");
    expect(error.status).toBe(422);
    expect(error.details).toEqual([{ path: "title", message: expect.any(String) }]);
  });

  it("hides the message of unexpected errors", () => {
    const error = toAppError(new Error("db password leaked in message"));
    expect(error.code).toBe("INTERNAL");
    expect(error.status).toBe(500);
    expect(error.message).not.toContain("password");
  });
});
