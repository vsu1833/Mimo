import { describe, expect, it, vi } from "vitest";
import { withErrorHandling } from "./api";
import { AppError } from "./errors";

describe("withErrorHandling", () => {
  it("returns the handler response on success", async () => {
    const handler = withErrorHandling(async () => Response.json({ hello: "world" }));
    const res = await handler();
    expect(await res.json()).toEqual({ hello: "world" });
  });

  it("serializes expected errors into the API envelope", async () => {
    const handler = withErrorHandling(async () => {
      throw new AppError("FORBIDDEN", "Not allowed");
    });
    const res = await handler();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      ok: false,
      error: { code: "FORBIDDEN", message: "Not allowed" },
    });
  });

  it("returns a generic 500 and logs unexpected errors", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = withErrorHandling(async () => {
      throw new Error("boom");
    });
    const res = await handler();
    const body = await res.json();
    expect(res.status).toBe(500);
    expect(body.error.code).toBe("INTERNAL");
    expect(body.error.message).not.toContain("boom");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
